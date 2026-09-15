import { localApiRequest } from "./localApi";
// These synchronous service operations finish only after verification. Aborting
// the browser request does not cancel the underlying backup or restore.
const verifiedOperation = { timeoutMs: null };

export type BackupDestinationKind = "folder" | "removable-drive" | "mounted-nas" | "cloud-sync-folder";
export type BackupDestination = {
  id: string; farmContextId: string; label: string; kind: BackupDestinationKind; path: string;
  status: "unknown" | "available" | "unavailable" | "low-space";
  availableBytes: number | null; lastCheckedAt: string | null; lastError: string | null;
  createdAt: string; updatedAt: string;
};
export type BackupManifest = {
  backupId: string; kind: "full" | "incremental"; createdAt: string; applicationVersion: string;
  dataSchemaVersion: number; completeness: "complete";
  entries: Array<{ path: string; sha256: string; byteLength: number; role: string }>;
};
export type BackupRun = {
  id: string; farmContextId: string; destinationId: string; kind: "full" | "incremental";
  parentBackupId: string | null;
  status: "planned" | "snapshotting" | "encrypting" | "finalizing" | "verifying" | "complete" | "cancelled" | "failed" | "interrupted";
  progressPercent: number; cancellationRequested: boolean; archivePath: string | null;
  manifest: BackupManifest | null; errorCode: string | null; errorMessage: string | null;
  createdAt: string; startedAt: string | null; completedAt: string | null;
};

export const activeBackup = (run: BackupRun) =>
  ["planned", "snapshotting", "encrypting", "finalizing", "verifying"].includes(run.status);

export function platformPathGuidance(userAgent = navigator.userAgent): string {
  return /Mac|iPhone|iPad/.test(userAgent)
    ? "Use an existing mounted path such as /Volumes/Farm Backups."
    : "Use an existing absolute path such as D:\\Farm Backups or a mounted UNC share.";
}

export const listBackupDestinations = () => localApiRequest<BackupDestination[]>("/api/backup-destinations");
export const saveBackupDestination = (input: { id?: string; label: string; kind: BackupDestinationKind; path: string }) =>
  localApiRequest<BackupDestination>("/api/backup-destinations", { method: "POST", body: JSON.stringify(input) });
export const testBackupDestination = (id: string) =>
  localApiRequest<BackupDestination>("/api/backup-destinations/" + encodeURIComponent(id) + "/test", { method: "POST" });
export const listBackups = () => localApiRequest<BackupRun[]>("/api/backups");
export const createFullBackup = (runId: string, destinationId: string, passphrase: string) =>
  localApiRequest<{ backupId: string; archivePath: string; manifest: BackupManifest }>("/api/backups", {
    method: "POST", body: JSON.stringify({ runId, destinationId, passphrase }),
  }, verifiedOperation);
export const cancelBackup = (runId: string) =>
  localApiRequest<void>("/api/backups/" + encodeURIComponent(runId) + "/cancel", { method: "POST" });

export type RestoreConflict = {
  recordId: string; owner: string; kind: "divergent-id" | "source-collision";
  currentVersion: number | null; backupVersion: number;
};
export type RestorePreview = {
  restoreId: string; backupId: string; mode: "full" | "selected" | "new-installation";
  sourceInstallationId: string; sourceFarmContextId: string;
  migrationFrom: number; migrationTo: number; migrationRequired: boolean;
  selectedOwners: string[]; conflicts: RestoreConflict[];
  recordCount: number; attachmentCount: number; confirmation: string;
};
export type RecoveryReport = {
  restoreId: string; status: "complete" | "rolled-back" | "failed"; mode: string; sourceBackupId: string;
  safetyBackupPath: string | null; restoredRecords: number | null; restoredAttachments: number | null;
  keptCurrentConflicts: number | null; foreignKeyViolations: number | null; missingAttachments: number | null;
  ownerMemberships: number | null; migrationFrom: number; migrationTo: number; rollbackAvailable: boolean; errorMessage?: string;
};

export const previewRestore = (input: {
  archivePath: string; passphrase: string; mode: RestorePreview["mode"]; selectedOwners: string[];
}) => localApiRequest<RestorePreview>("/api/restores/preview", {
  method: "POST", body: JSON.stringify(input),
}, verifiedOperation);
export const applyRestore = (
  id: string,
  input: { passphrase: string; safetyDestinationId: string; confirmation: string; resolutions: Record<string, "use-backup" | "keep-current"> },
) => localApiRequest<RecoveryReport>("/api/restores/" + encodeURIComponent(id) + "/apply", {
  method: "POST", body: JSON.stringify(input),
}, verifiedOperation);
export const rollbackRestore = (id: string, passphrase: string) =>
  localApiRequest<RecoveryReport>("/api/restores/" + encodeURIComponent(id) + "/rollback", {
    method: "POST", body: JSON.stringify({ passphrase, confirmation: "ROLLBACK " + id }),
  }, verifiedOperation);
export const listRestoreReports = () => localApiRequest<RecoveryReport[]>("/api/restores");

export type BackupPolicy = {
  id: string; farmContextId: string; destinationId: string; label: string;
  cadence: "manual" | "daily" | "weekly" | "on-exit"; localTime: string; weekday: number | null;
  timezoneOffsetMinutes: number; keepLast: number; tieredRetention: boolean; enabled: boolean;
  lastEvaluatedAt: string | null; lastDueAt: string | null; lastCompletedAt: string | null;
};
export type PolicyEvaluation = {
  policyId: string; label: string; destinationId: string; dueAt: string | null;
  due: boolean; missed: boolean; destinationStatus: string; executionCapability: string;
};
export type BackupHealth = {
  generatedAt: string; status: "ok" | "degraded"; databaseIntegrity: string;
  foreignKeyViolations: number; schemaVersion: number; destinationsUnavailable: number;
  destinationsLowSpace: number; missedSchedules: number; missingAttachments: number;
  orphanAttachmentMetadata: number; orphanAttachmentFiles: number; incompleteWrites: number;
  activeIncompleteRuns: number; storage: Record<string, number>;
};
export type RetentionPlan = {
  operationId: string; policyId: string; destinationId: string;
  keep: string[]; prune: string[]; reclaimBytes: number;
};
export type RepairPlan = {
  operationId: string; actions: Array<{ kind: string; target: string; bytes: number }>; reclaimBytes: number;
};
export type SupportBundle = {
  format: string; generatedAt: string; applicationVersion: string; platform: string;
  installationFingerprint: string; health: BackupHealth;
  openDiagnosticCodes: Array<[string, number]>; recentBackupStates: Array<[string, number]>;
  includedCategories: string[]; supportCaseId: string | null; reproductionSteps: string | null; privacy: string;
};

export const listBackupPolicies = () => localApiRequest<BackupPolicy[]>("/api/backup-policies");
export const saveBackupPolicy = (input: Omit<BackupPolicy, "id" | "farmContextId" | "lastEvaluatedAt" | "lastDueAt" | "lastCompletedAt"> & { id?: string }) =>
  localApiRequest<BackupPolicy>("/api/backup-policies", { method: "POST", body: JSON.stringify(input) });
export const evaluateBackupPolicies = () =>
  localApiRequest<PolicyEvaluation[]>("/api/backup-policies/evaluate", { method: "POST" });
export const getBackupHealth = () => localApiRequest<BackupHealth>("/api/backup-health");
export const previewRetention = (policyId: string) =>
  localApiRequest<RetentionPlan>("/api/backup-retention/preview", { method: "POST", body: JSON.stringify({ policyId }) });
export const applyRetention = (plan: RetentionPlan) =>
  localApiRequest("/api/backup-retention/" + encodeURIComponent(plan.operationId) + "/apply", {
    method: "POST", body: JSON.stringify({ confirmation: "PRUNE " + plan.operationId }),
  });
export const previewBackupRepair = () =>
  localApiRequest<RepairPlan>("/api/backup-repair/preview", { method: "POST" });
export const applyBackupRepair = (plan: RepairPlan) =>
  localApiRequest("/api/backup-repair/" + encodeURIComponent(plan.operationId) + "/apply", {
    method: "POST", body: JSON.stringify({ confirmation: "REPAIR " + plan.operationId }),
  });
export type SupportBundleRequest = { categories: string[]; supportCaseId?: string; reproductionSteps?: string };
export const createSupportBundle = (request: SupportBundleRequest = { categories: [] }) =>
  localApiRequest<SupportBundle>("/api/backup-support-bundle", { method: "POST", body: JSON.stringify(request) });

export type RemoteBackupDestination = {
  id: string; farmContextId: string; label: string; adapter: "s3-compatible";
  endpoint: string; region: string; bucket: string; prefix: string;
  status: "unknown" | "available" | "unavailable"; lastCheckedAt: string | null;
  lastErrorCode: string | null; createdAt: string; updatedAt: string;
};
export type RemoteUploadResult = {
  uploadId: string; objectKey: string; status: "complete";
  resumedParts: number; uploadedParts: number; verifiedSha256: string;
};
export type RemoteRetentionPlan = {
  operationId: string; destinationId: string; keep: string[]; prune: string[];
};
export const listRemoteDestinations = () =>
  localApiRequest<RemoteBackupDestination[]>("/api/remote-backup-destinations");
export const saveRemoteDestination = (input: {
  id?: string; label: string; endpoint: string; region: string; bucket: string; prefix: string;
  accessKeyId: string; secretAccessKey: string; sessionToken?: string;
}) => localApiRequest<RemoteBackupDestination>("/api/remote-backup-destinations", {
  method: "POST", body: JSON.stringify(input),
});
export const testRemoteDestination = (id: string) =>
  localApiRequest<RemoteBackupDestination>("/api/remote-backup-destinations/" + encodeURIComponent(id) + "/test", { method: "POST" });
export const uploadRemoteBackup = (destinationId: string, backupRunId: string) =>
  localApiRequest<RemoteUploadResult>("/api/remote-backup-destinations/" + encodeURIComponent(destinationId) + "/upload", {
    method: "POST", body: JSON.stringify({ backupRunId }),
  });
export const previewRemoteRetention = (destinationId: string, keepLast: number) =>
  localApiRequest<RemoteRetentionPlan>("/api/remote-backup-destinations/" + encodeURIComponent(destinationId) + "/retention/preview", {
    method: "POST", body: JSON.stringify({ keepLast }),
  });
export const applyRemoteRetention = (plan: RemoteRetentionPlan) =>
  localApiRequest<RemoteRetentionPlan>("/api/remote-backup-retention/" + encodeURIComponent(plan.operationId) + "/apply", {
    method: "POST", body: JSON.stringify({ confirmation: "DELETE REMOTE " + plan.operationId }),
  });
