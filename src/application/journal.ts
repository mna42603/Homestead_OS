export const CHANGE_JOURNAL_VERSION = 'change-journal.v1' as const;

export type JournalOwner = 'tasks' | 'calendar' | 'scheduling' | 'audit' | 'inventory' | 'documents' | 'context' | 'platform';
export type JournalAction = 'created' | 'updated' | 'archived' | 'corrected' | 'voided' | 'materialized';

export type ChangeJournalEntry = {
  schemaVersion: typeof CHANGE_JOURNAL_VERSION;
  eventId: string;
  farmContextId: string;
  position: number;
  owner: JournalOwner;
  aggregateType: string;
  aggregateId: string;
  aggregateVersion: string;
  action: JournalAction;
  operationId: string;
  correlationId: string;
  causationId: string | null;
  actorId: string;
  occurredAt: string;
  recordedAt: string;
  payload: Record<string, string | number | boolean | null>;
};

export type JournalPage = { entries: ChangeJournalEntry[]; nextPosition: number; highWatermark: number };
export type ConsumerCheckpoint = { consumerId: string; farmContextId: string; position: number; updatedAt: string };

export interface ChangeJournalReaderPort {
  readAfter(farmContextId: string, position: number, limit: number): JournalPage;
  checkpoint(consumerId: string, farmContextId: string, position: number, updatedAt: string): ConsumerCheckpoint;
  consumerCheckpoint(consumerId: string, farmContextId: string): ConsumerCheckpoint | null;
}

export function readJournalPage(entries: readonly ChangeJournalEntry[], farmContextId: string, position: number, limit: number): JournalPage {
  if (!Number.isInteger(position) || position < 0) throw new Error('Journal position must be a non-negative integer.');
  if (!Number.isInteger(limit) || limit < 1 || limit > 1000) throw new Error('Journal page limit must be between 1 and 1000.');
  const farmEntries = entries.filter(entry => entry.farmContextId === farmContextId).sort((a, b) => a.position - b.position);
  const page = farmEntries.filter(entry => entry.position > position).slice(0, limit);
  return { entries: page, nextPosition: page.at(-1)?.position ?? position, highWatermark: farmEntries.at(-1)?.position ?? 0 };
}

export function canCompactJournal(boundary: number, requiredConsumers: readonly string[], checkpoints: readonly ConsumerCheckpoint[]) {
  if (!Number.isInteger(boundary) || boundary < 0) return false;
  return requiredConsumers.every(consumerId => checkpoints.some(checkpoint => checkpoint.consumerId === consumerId && checkpoint.position >= boundary));
}
