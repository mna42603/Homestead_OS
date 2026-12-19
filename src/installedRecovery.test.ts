// @vitest-environment jsdom
import { expect, it, vi } from "vitest";
import { login, confirmAccountPassword, bootstrapOwner, bootstrapStatus } from "./userAccounts";
import { localApiRequest, localApiBlob } from "./localApi";
import type { SharedDocument } from "./documentClient";
import { DataPlatformClient } from "./dataPlatform";
import { saveBackupDestination, createFullBackup, previewRestore, applyRestore, rollbackRestore } from "./backupClient";
const env = (globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process.env;
it.skipIf(!env.HOMESTEAD_ACCEPTANCE_URL)("restores encrypted work, rejects a wrong password, and rolls back a restore", async () => {
  const base = env.HOMESTEAD_ACCEPTANCE_URL!, password = env.HOMESTEAD_ACCEPTANCE_PASSWORD!, destinationPath = env.HOMESTEAD_ACCEPTANCE_BACKUPS!;
  if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(base) || !password || !destinationPath) throw new Error("Isolated recovery fixture is required.");
  const fetch = globalThis.fetch;
  let activeBase = base;
  vi.stubGlobal("fetch", (path: string, init?: RequestInit) => fetch(new URL(path, activeBase).href, init));
  try {
    await login("acceptance_owner", password);
    const client = new DataPlatformClient(), context = await client.context();
    const findTask = async () => (await client.list({ farmContextId: context.farmContextId, owner: "tasks" })).items.find(item => (item.payload as { id?: string }).id === "acceptance-fence")!;
    const original = await findTask(); expect(original).toBeDefined();
    const removable = await localApiRequest<SharedDocument>("/api/documents", { method: "POST", body: JSON.stringify({ id: "document:acceptance-removable", owner: "tasks", recordId: original.id, fileName: "removable.txt", mediaType: "text/plain", contentBase64: btoa("Synthetic removable evidence"), privacyClass: "household", category: "evidence" }) });
    const other = (await client.list({ farmContextId: context.farmContextId, owner: "tasks" })).items.find(item => item.id !== original.id)!;
    const forRecord = (id: string) => localApiRequest<SharedDocument[]>(`/api/documents?owner=tasks&record_id=${encodeURIComponent(id)}`);
    expect(await forRecord(other.id)).toHaveLength(0);
    await localApiRequest(`/api/documents/${encodeURIComponent(removable.id)}/links`, { method: "POST", body: JSON.stringify({ id: "link:acceptance-removable", owner: "tasks", recordId: other.id }) });
    expect(await forRecord(other.id)).toHaveLength(1);
    await localApiRequest(`/api/documents/${encodeURIComponent(removable.id)}/links/link%3Aacceptance-removable`, { method: "DELETE" });
    expect(await forRecord(other.id)).toHaveLength(0);
    expect(await forRecord(original.id)).toHaveLength(1);
    expect(await (await localApiBlob(`/api/documents/${encodeURIComponent(removable.id)}`)).text()).toBe("Synthetic removable evidence");
    await localApiRequest(`/api/documents/${encodeURIComponent(removable.id)}`, { method: "DELETE" });
    expect(await forRecord(original.id)).toHaveLength(0);
    // Exercise a substantial document near the V1 per-file limit, rather than
    // proving recovery only with a few bytes of metadata-like evidence.
    const evidence = "Synthetic fence inspection evidence: north gate checked.\n" + "SYNTHETIC ".repeat(64_000);
    const changedEvidence = "Synthetic replacement after backup.";
    const document = await localApiRequest<SharedDocument>("/api/documents", { method: "POST", body: JSON.stringify({
      id: "document:acceptance-recovery", owner: "tasks", recordId: original.id,
      fileName: "inspection.txt", mediaType: "text/plain", contentBase64: btoa(evidence),
      privacyClass: "household", category: "evidence", safeCaption: "Synthetic inspection evidence",
    }) });
    async function verifyDocument(content: string, version: number) {
      const documents = await localApiRequest<SharedDocument[]>(`/api/documents?owner=tasks&record_id=${encodeURIComponent(original.id)}`);
      expect(documents).toHaveLength(1);
      expect(documents[0]).toMatchObject({ id: document.id, currentVersion: version, fileName: "inspection.txt" });
      if (version === 1) expect(documents[0].contentHash).toBe(document.contentHash);
      const downloaded = await (await localApiBlob(`/api/documents/${encodeURIComponent(document.id)}`)).text();
      expect(downloaded.length).toBe(content.length);
      expect(downloaded === content).toBe(true);
    }
    await verifyDocument(evidence, 1);
    const destination = await saveBackupDestination({ label: "Synthetic recovery destination", kind: "folder", path: destinationPath });
    const backup = await createFullBackup(crypto.randomUUID(), destination.id, password);
    expect(backup.manifest.completeness).toBe("complete");
    await localApiRequest(`/api/documents/${encodeURIComponent(document.id)}/versions`, { method: "POST", body: JSON.stringify({
      fileName: "inspection.txt", mediaType: "text/plain", contentBase64: btoa(changedEvidence),
    }) });
    await client.transact(crypto.randomUUID(), context.farmContextId, [{ ...original, status: "active", expectedVersion: original.recordVersion, payload: { ...(original.payload as object), title: "Synthetic after-backup edit" } }]);
    await expect(previewRestore({ archivePath: backup.archivePath, passphrase: password + "wrong", mode: "full", selectedOwners: [] })).rejects.toThrow();
    expect((await findTask()).payload).toMatchObject({ title: "Synthetic after-backup edit" });
    await expect(previewRestore({ archivePath: backup.archivePath, passphrase: password, mode: "selected", selectedOwners: ["tasks"] })).rejects.toThrow("shared documents");
    expect((await findTask()).payload).toMatchObject({ title: "Synthetic after-backup edit" });
    await verifyDocument(changedEvidence, 2);
    async function restore() {
      const preview = await previewRestore({ archivePath: backup.archivePath, passphrase: password, mode: "full", selectedOwners: [] });
      expect(preview.attachmentCount).toBe(1);
      await confirmAccountPassword(password);
      const report = await applyRestore(preview.restoreId, { passphrase: password, safetyDestinationId: destination.id, confirmation: preview.confirmation, resolutions: Object.fromEntries(preview.conflicts.map(item => [item.recordId, "use-backup" as const])) });
      expect(report).toMatchObject({ status: "complete", foreignKeyViolations: 0, missingAttachments: 0, rollbackAvailable: true });
      await login("acceptance_owner", password);
      expect((await findTask()).payload).toEqual(original.payload);
      await verifyDocument(evidence, 1);
      return preview.restoreId;
    }
    const restored = await restore();
    if (env.HOMESTEAD_ACCEPTANCE_INTERRUPT_AFTER_RESTORE === "1") return;
    await confirmAccountPassword(password);
    expect((await rollbackRestore(restored, password)).status).toBe("rolled-back");
    await login("acceptance_owner", password);
    expect((await findTask()).payload).toMatchObject({ title: "Synthetic after-backup edit" });
    await verifyDocument(changedEvidence, 2);
    await restore();
    const target = env.HOMESTEAD_ACCEPTANCE_RECOVERY_URL;
    if (target) {
      if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(target) || target === base) throw new Error("A separate isolated recovery service is required.");
      activeBase = target;
      localStorage.clear(); sessionStorage.clear();
      expect((await bootstrapStatus()).needs_owner).toBe(true);
      await bootstrapOwner({ username: "recovery_bootstrap", display_name: "Temporary Recovery Owner", password, role: "owner" }, env.HOMESTEAD_BOOTSTRAP_TOKEN ?? "");
      const targetContext = await client.context();
      expect(targetContext.farmContextId).not.toBe(context.farmContextId);
      const safety = await saveBackupDestination({ label: "Synthetic new-installation safety", kind: "folder", path: destinationPath });
      const preview = await previewRestore({ archivePath: backup.archivePath, passphrase: password, mode: "new-installation", selectedOwners: [] });
      await confirmAccountPassword(password);
      const report = await applyRestore(preview.restoreId, { passphrase: password, safetyDestinationId: safety.id, confirmation: preview.confirmation, resolutions: {} });
      expect(report).toMatchObject({ status: "complete", foreignKeyViolations: 0, missingAttachments: 0, rollbackAvailable: true });
      expect(report.restoredAttachments).toBeGreaterThan(0);
      await login("acceptance_owner", password);
      const recoveredContext = await client.context();
      expect(recoveredContext.farmContextId).toBe(context.farmContextId);
      expect(recoveredContext.installationId).toBe(targetContext.installationId);
      const restoredTask = (await client.list({ farmContextId: recoveredContext.farmContextId, owner: "tasks" })).items.find(item => item.id === original.id);
      expect(restoredTask?.payload).toEqual(original.payload);
      await verifyDocument(evidence, 1);
      await confirmAccountPassword(password);
      expect((await rollbackRestore(preview.restoreId, password)).status).toBe("rolled-back");
      await login("recovery_bootstrap", password);
      expect((await client.context()).farmContextId).toBe(targetContext.farmContextId);
      expect((await client.list({ farmContextId: targetContext.farmContextId, owner: "tasks" })).items).toHaveLength(0);
      const repeat = await previewRestore({ archivePath: backup.archivePath, passphrase: password, mode: "new-installation", selectedOwners: [] });
      await confirmAccountPassword(password);
      expect((await applyRestore(repeat.restoreId, { passphrase: password, safetyDestinationId: safety.id, confirmation: repeat.confirmation, resolutions: {} })).status).toBe("complete");
      await login("acceptance_owner", password);
      await verifyDocument(evidence, 1);
    }
  } finally { vi.unstubAllGlobals(); }
}, 180000);
