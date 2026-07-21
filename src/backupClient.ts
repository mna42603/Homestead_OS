import { localApiRequest } from "./localApi";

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
  });
export const cancelBackup = (runId: string) =>
  localApiRequest<void>("/api/backups/" + encodeURIComponent(runId) + "/cancel", { method: "POST" });
