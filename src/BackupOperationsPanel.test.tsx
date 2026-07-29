// @vitest-environment jsdom

import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  listBackupPolicies: vi.fn(), getBackupHealth: vi.fn(), createSupportBundle: vi.fn(),
  evaluateBackupPolicies: vi.fn(), previewBackupRepair: vi.fn(), previewRetention: vi.fn(),
  saveBackupPolicy: vi.fn(), applyBackupRepair: vi.fn(), applyRetention: vi.fn(),
}));
vi.mock("./backupClient", () => ({
  ...mocks,
}));

import { BackupOperationsPanel } from "./BackupOperationsPanel";

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const health = { generatedAt: "2026-07-26T00:00:00Z", status: "ok", databaseIntegrity: "ok", foreignKeyViolations: 0, schemaVersion: 5, destinationsUnavailable: 0, destinationsLowSpace: 0, missedSchedules: 0, missingAttachments: 0, orphanAttachmentMetadata: 0, orphanAttachmentFiles: 0, incompleteWrites: 0, activeIncompleteRuns: 0, storage: { totalBytes: 0, backupsBytes: 0 } };
const bundle = { format: "homestead-support-bundle.v2", generatedAt: "2026-07-26T00:00:00Z", applicationVersion: "0.1.0", platform: "windows", installationFingerprint: "opaque", health, openDiagnosticCodes: [], recentBackupStates: [], includedCategories: ["system-health"], supportCaseId: "CASE-240", reproductionSteps: "The preview is visible.", privacy: "Aggregate-only preview." };

beforeEach(() => {
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  document.body.innerHTML = ""; host = document.createElement("div"); document.body.append(host); root = createRoot(host);
  mocks.listBackupPolicies.mockReset().mockResolvedValue([]); mocks.getBackupHealth.mockReset().mockResolvedValue(health);
  mocks.createSupportBundle.mockReset().mockResolvedValue(bundle);
});
afterEach(async () => { await act(async () => root.unmount()); document.body.innerHTML = ""; });

function setInput(input: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const prototype = input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(prototype, "value")?.set?.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

describe("support bundle preview", () => {
  it("previews user-selected aggregate diagnostics before a download is offered", async () => {
    await act(async () => { root.render(<BackupOperationsPanel destinations={[]} />); await new Promise(resolve => setTimeout(resolve, 0)); });
    const fields = host.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(".support-bundle-form input, .support-bundle-form textarea");
    await act(async () => { setInput(fields[3], "CASE-240"); setInput(fields[4], "The preview is visible."); });
    const preview = [...host.querySelectorAll<HTMLButtonElement>("button")].find(button => button.textContent?.includes("Preview support bundle"))!;
    expect(host.textContent).not.toContain("Download reviewed bundle");
    await act(async () => { preview.click(); await new Promise(resolve => setTimeout(resolve, 0)); });
    expect(mocks.createSupportBundle).toHaveBeenCalledWith(expect.objectContaining({ supportCaseId: "CASE-240", reproductionSteps: "The preview is visible." }));
    expect(host.textContent).toContain("Redacted support-bundle preview");
    expect(host.textContent).toContain("Download reviewed bundle");
  });
});
