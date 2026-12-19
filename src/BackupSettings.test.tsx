// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ listBackupDestinations: vi.fn(), listBackups: vi.fn(), createFullBackup: vi.fn(), cancelBackup: vi.fn(), saveBackupDestination: vi.fn(), testBackupDestination: vi.fn() }));
vi.mock("./backupClient", () => ({ ...mocks, activeBackup: (run: { status: string }) => ["planned", "snapshotting", "encrypting", "finalizing", "verifying"].includes(run.status), platformPathGuidance: () => "" }));
vi.mock("./RestorePanel", () => ({ RestorePanel: () => null }));
vi.mock("./BackupOperationsPanel", () => ({ BackupOperationsPanel: () => null }));
vi.mock("./RemoteBackupPanel", () => ({ RemoteBackupPanel: () => null }));
import { BackupSettings } from "./BackupSettings";
let host: HTMLDivElement, root: ReturnType<typeof createRoot>;
beforeEach(() => {
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
  vi.resetAllMocks();
  mocks.listBackupDestinations.mockResolvedValue([{ id: "destination:test", label: "Synthetic backups", kind: "folder", status: "available", availableBytes: 100000000 }]);
  mocks.listBackups.mockResolvedValue([]);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });
it("submits one backup for repeated clicks and removes the started message on failure", async () => {
  let fail!: (error: Error) => void;
  mocks.createFullBackup.mockImplementation(() => new Promise((_resolve, reject) => { fail = reject; }));
  await act(async () => root.render(<BackupSettings />));
  const input = host.querySelector<HTMLInputElement>('input[type="password"]')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "synthetic backup phrase");
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  const create = [...host.querySelectorAll("button")].find(button => button.textContent?.includes("Create and verify"))!;
  await act(async () => { create.click(); create.click(); });
  expect(mocks.createFullBackup).toHaveBeenCalledTimes(1);
  expect(host.textContent).toContain("Backup started");
  await act(async () => fail(new Error("Destination disconnected")));
  expect(host.querySelector('[role="alert"]')?.textContent).toBe("Destination disconnected");
  expect(host.textContent).not.toContain("Backup started");
  expect(input.value).toBe("synthetic backup phrase");
});
