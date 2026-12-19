// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { BackupDestination, BackupRun } from "./backupClient";
const mocks = vi.hoisted(() => ({ listBackups: vi.fn(), listRestoreReports: vi.fn(), previewRestore: vi.fn(), applyRestore: vi.fn(), rollbackRestore: vi.fn(), confirmAccountPassword: vi.fn() }));
vi.mock("./backupClient", () => mocks);
vi.mock("./userAccounts", () => ({ confirmAccountPassword: mocks.confirmAccountPassword }));
import { RestorePanel } from "./RestorePanel";
let host: HTMLDivElement, root: ReturnType<typeof createRoot>;
beforeEach(() => {
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
  vi.resetAllMocks();
  mocks.listBackups.mockResolvedValue([{ id: "backup:verified", status: "complete", archivePath: "D:\\Backups\\known.age", kind: "full", createdAt: "2026-09-14T12:00:00Z", destinationId: "destination:test" }, { id: "backup:failed", status: "failed", archivePath: "D:\\Backups\\failed.age" }]);
  mocks.listRestoreReports.mockResolvedValue([]);
  mocks.previewRestore.mockResolvedValue({ restoreId: "restore:test", conflicts: [{ recordId: "task:one", owner: "tasks", kind: "divergent-id" }], recordCount: 1, attachmentCount: 1, migrationFrom: 5, migrationTo: 5 });
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });
it("shows a newly completed backup without reloading the page", async () => {
  await act(async () => root.render(<RestorePanel destinations={[]} knownBackups={[]} />));
  expect(mocks.listBackups).not.toHaveBeenCalled();
  const completed = { id: "backup:new", status: "complete", archivePath: "D:\\Backups\\new.age", kind: "full", createdAt: "2026-09-14T12:00:00Z" } as BackupRun;
  await act(async () => root.render(<RestorePanel destinations={[]} knownBackups={[completed]} />));
  expect([...host.querySelectorAll("option")].some(option => option.value === completed.archivePath)).toBe(true);
});
const button = (text: string) => [...host.querySelectorAll("button")].find(item => item.textContent?.includes(text))!;
it("shows an interrupted recovery and offers credential-protected rollback without claiming verified counts", async () => {
  mocks.listRestoreReports.mockResolvedValue([{ restoreId: "restore:failed", status: "failed", mode: "full", errorMessage: "Recovery was interrupted. Use the recorded safety backup to roll back.", safetyBackupPath: "D:\\Backups\\safety.age", rollbackAvailable: true, restoredRecords: null, restoredAttachments: null }]);
  await act(async () => root.render(<RestorePanel destinations={[]} knownBackups={[]} />));
  expect(host.querySelector('[role="alert"]')?.textContent).toContain("interrupted");
  expect(host.querySelector(".restore-reports")?.textContent).not.toContain("records ·");
  expect(button("Rollback").disabled).toBe(true);
  await act(async () => {
    const passwords = host.querySelectorAll<HTMLInputElement>('input[type="password"]');
    setInput(passwords[0], "synthetic backup phrase"); setInput(passwords[1], "synthetic current password");
  });
  expect(button("Rollback").disabled).toBe(false);
});
function setInput(input: HTMLInputElement, value: string) {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}
it("reuses a known backup path and requires an explicit conflict choice", async () => {
  await act(async () => root.render(<RestorePanel destinations={[{ id: "destination:test", label: "Farm backups", status: "available" } as BackupDestination]} />));
  const saved = host.querySelector("select")!;
  expect(saved.options).toHaveLength(2);
  await act(async () => { saved.value = "D:\\Backups\\known.age"; saved.dispatchEvent(new Event("change", { bubbles: true })); });
  expect(host.querySelector("input")!.value).toBe("D:\\Backups\\known.age");
  await act(async () => {
    const passwords = host.querySelectorAll<HTMLInputElement>('input[type="password"]');
    setInput(passwords[0], "synthetic backup phrase"); setInput(passwords[1], "synthetic account password");
  });
  await act(async () => button("Validate and preview").click());
  expect(mocks.previewRestore).toHaveBeenCalledWith(expect.objectContaining({ archivePath: "D:\\Backups\\known.age" }));
  expect(button("Create safety backup and restore").disabled).toBe(true);
  const conflict = host.querySelector<HTMLSelectElement>(".restore-preview select")!;
  expect(conflict.value).toBe("");
  await act(async () => { conflict.value = "use-backup"; conflict.dispatchEvent(new Event("change", { bubbles: true })); });
  expect(button("Create safety backup and restore").disabled).toBe(false);
  expect(mocks.applyRestore).not.toHaveBeenCalled();
});
