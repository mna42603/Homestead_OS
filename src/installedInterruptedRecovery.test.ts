// @vitest-environment jsdom
import { expect, it, vi } from "vitest";
import { login, confirmAccountPassword } from "./userAccounts";
import { listRestoreReports, rollbackRestore } from "./backupClient";
import { DataPlatformClient } from "./dataPlatform";
import { localApiRequest, localApiBlob } from "./localApi";
import type { SharedDocument } from "./documentClient";
const env = (globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process.env;
it.skipIf(env.HOMESTEAD_ACCEPTANCE_INTERRUPT_AFTER_RESTORE !== "1")("recovers an interrupted restore report and rolls back its verified safety backup", async () => {
  const base = env.HOMESTEAD_ACCEPTANCE_URL!, password = env.HOMESTEAD_ACCEPTANCE_PASSWORD!;
  if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(base) || !password) throw new Error("Isolated interruption fixture required.");
  const fetch = globalThis.fetch;
  vi.stubGlobal("fetch", (path: string, init?: RequestInit) => fetch(new URL(path, base).href, init));
  try {
    await login("acceptance_owner", password);
    const failed = (await listRestoreReports()).find(report => report.status === "failed")!;
    expect(failed).toMatchObject({ rollbackAvailable: true, restoredRecords: null, foreignKeyViolations: null });
    expect(failed.errorMessage).toContain("interrupted");
    await expect(rollbackRestore(failed.restoreId, password)).rejects.toMatchObject({ status: 403 });
    await confirmAccountPassword(password);
    expect((await rollbackRestore(failed.restoreId, password)).status).toBe("rolled-back");
    await login("acceptance_owner", password);
    const client = new DataPlatformClient(), context = await client.context();
    const task = (await client.list({ farmContextId: context.farmContextId, owner: "tasks" })).items.find(item => (item.payload as { id?: string }).id === "acceptance-fence")!;
    expect(task.payload).toMatchObject({ title: "Synthetic after-backup edit" });
    const docs = await localApiRequest<SharedDocument[]>(`/api/documents?owner=tasks&record_id=${encodeURIComponent(task.id)}`);
    expect(docs).toHaveLength(1); expect(docs[0].currentVersion).toBe(2);
    expect(await (await localApiBlob(`/api/documents/${encodeURIComponent(docs[0].id)}`)).text()).toBe("Synthetic replacement after backup.");
    expect((await listRestoreReports()).find(report => report.restoreId === failed.restoreId)?.status).toBe("rolled-back");
  } finally { vi.unstubAllGlobals(); }
}, 120000);
