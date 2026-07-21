export const BACKGROUND_JOB_VERSION = 'background-job.v1' as const;

export type BackgroundJobType = 'recurrence-roll-forward' | 'hazard-poll' | 'backup' | 'sync' | 'search-index' | 'scheduled-report' | 'import' | 'update' | 'sensor-ingest';
export type BackgroundJobOwner = 'scheduling' | 'hazards' | 'backup' | 'sync' | 'search' | 'reporting' | 'imports' | 'updates' | 'sensors';
export type BackgroundJobState = 'queued' | 'running' | 'retry-wait' | 'succeeded' | 'cancelled' | 'dead-letter';

export const BACKGROUND_JOB_OWNERS: Readonly<Record<BackgroundJobType, BackgroundJobOwner>> = Object.freeze({
  'recurrence-roll-forward': 'scheduling',
  'hazard-poll': 'hazards',
  backup: 'backup',
  sync: 'sync',
  'search-index': 'search',
  'scheduled-report': 'reporting',
  import: 'imports',
  update: 'updates',
  'sensor-ingest': 'sensors',
});

export type RetryPolicy = { maxAttempts: number; initialDelayMs: number; multiplier: number; maxDelayMs: number };
export type JobLease = { token: string; workerId: string; acquiredAt: string; heartbeatAt: string; expiresAt: string };
export type BackgroundJob = {
  schemaVersion: typeof BACKGROUND_JOB_VERSION;
  id: string;
  farmContextId: string | null;
  type: BackgroundJobType;
  owner: BackgroundJobOwner;
  dedupKey: string;
  payload: Record<string, string | number | boolean | null>;
  state: BackgroundJobState;
  priority: number;
  attempt: number;
  retry: RetryPolicy;
  runAfter: string;
  lease: JobLease | null;
  cancelRequestedAt: string | null;
  lastErrorCode: string | null;
  lastErrorMessage: string | null;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
};

export type EnqueueJob = Omit<BackgroundJob, 'schemaVersion' | 'owner' | 'state' | 'attempt' | 'lease' | 'cancelRequestedAt' | 'lastErrorCode' | 'lastErrorMessage' | 'createdAt' | 'updatedAt' | 'completedAt'> & { createdAt: string };

const millis = (stamp: string) => Date.parse(stamp);
const iso = (value: number) => new Date(value).toISOString();
const active = (state: BackgroundJobState) => state === 'queued' || state === 'running' || state === 'retry-wait';

export function retryDelay(policy: RetryPolicy, failedAttempt: number) {
  return Math.min(policy.maxDelayMs, Math.round(policy.initialDelayMs * policy.multiplier ** Math.max(0, failedAttempt - 1)));
}

export class MemoryBackgroundJobStore {
  private readonly jobs = new Map<string, BackgroundJob>();

  enqueue(input: EnqueueJob): BackgroundJob {
    const duplicate = [...this.jobs.values()].find(job => job.owner === BACKGROUND_JOB_OWNERS[input.type] && job.type === input.type && job.farmContextId === input.farmContextId && job.dedupKey === input.dedupKey && active(job.state));
    if (duplicate) return structuredClone(duplicate);
    if (this.jobs.has(input.id)) throw new Error('Background job ID already exists.');
    if (!Number.isInteger(input.retry.maxAttempts) || input.retry.maxAttempts < 1) throw new Error('A job requires at least one attempt.');
    const job: BackgroundJob = { ...structuredClone(input), schemaVersion: BACKGROUND_JOB_VERSION, owner: BACKGROUND_JOB_OWNERS[input.type], state: 'queued', attempt: 0, lease: null, cancelRequestedAt: null, lastErrorCode: null, lastErrorMessage: null, createdAt: input.createdAt, updatedAt: input.createdAt, completedAt: null };
    this.jobs.set(job.id, job);
    return structuredClone(job);
  }

  claim(workerId: string, acceptedTypes: readonly BackgroundJobType[], now: string, leaseMs: number): BackgroundJob | null {
    if (leaseMs < 1000) throw new Error('Job leases must last at least one second.');
    const current = millis(now);
    const eligible = [...this.jobs.values()].filter(job => acceptedTypes.includes(job.type) && (
      (!job.cancelRequestedAt && (job.state === 'queued' || job.state === 'retry-wait') && millis(job.runAfter) <= current) ||
      (job.state === 'running' && job.lease !== null && millis(job.lease.expiresAt) <= current)
    )).sort((a, b) => b.priority - a.priority || millis(a.runAfter) - millis(b.runAfter) || a.id.localeCompare(b.id))[0];
    if (!eligible) return null;
    eligible.state = 'running';
    eligible.attempt += 1;
    eligible.lease = { token: `lease:${eligible.id}:${eligible.attempt}`, workerId, acquiredAt: now, heartbeatAt: now, expiresAt: iso(current + leaseMs) };
    eligible.updatedAt = now;
    return structuredClone(eligible);
  }

  heartbeat(jobId: string, token: string, now: string, leaseMs: number): BackgroundJob {
    const job = this.requireLease(jobId, token, now);
    job.lease!.heartbeatAt = now;
    job.lease!.expiresAt = iso(millis(now) + leaseMs);
    job.updatedAt = now;
    return structuredClone(job);
  }

  complete(jobId: string, token: string, now: string): BackgroundJob {
    const job = this.requireLease(jobId, token, now);
    if (job.cancelRequestedAt) return this.finishCancelled(job, now);
    job.state = 'succeeded';
    job.lease = null;
    job.completedAt = now;
    job.updatedAt = now;
    return structuredClone(job);
  }

  fail(jobId: string, token: string, now: string, code: string, message: string): BackgroundJob {
    const job = this.requireLease(jobId, token, now);
    if (job.cancelRequestedAt) return this.finishCancelled(job, now);
    job.lastErrorCode = code;
    job.lastErrorMessage = message;
    job.lease = null;
    job.updatedAt = now;
    if (job.attempt >= job.retry.maxAttempts) {
      job.state = 'dead-letter';
      job.completedAt = now;
    } else {
      job.state = 'retry-wait';
      job.runAfter = iso(millis(now) + retryDelay(job.retry, job.attempt));
    }
    return structuredClone(job);
  }

  requestCancellation(jobId: string, now: string): BackgroundJob {
    const job = this.jobs.get(jobId);
    if (!job) throw new Error('Background job was not found.');
    if (job.state === 'succeeded' || job.state === 'dead-letter' || job.state === 'cancelled') return structuredClone(job);
    job.cancelRequestedAt = now;
    job.updatedAt = now;
    if (job.state !== 'running') this.finishCancelled(job, now);
    return structuredClone(job);
  }

  get(jobId: string) { return structuredClone(this.jobs.get(jobId) ?? null); }
  list() { return structuredClone([...this.jobs.values()]); }

  private requireLease(jobId: string, token: string, now: string) {
    const job = this.jobs.get(jobId);
    if (!job || job.state !== 'running' || !job.lease || job.lease.token !== token) throw new Error('The worker does not own this job lease.');
    if (millis(job.lease.expiresAt) <= millis(now)) throw new Error('The job lease has expired.');
    return job;
  }

  private finishCancelled(job: BackgroundJob, now: string) {
    job.state = 'cancelled';
    job.lease = null;
    job.completedAt = now;
    job.updatedAt = now;
    return structuredClone(job);
  }
}
