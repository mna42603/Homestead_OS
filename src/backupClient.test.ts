// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import {
  activeBackup,
  applyRestore,
  cancelBackup,
  createFullBackup,
  platformPathGuidance,
  previewRestore,
  rollbackRestore,
  evaluateBackupPolicies,
  previewBackupRepair,
  createSupportBundle,
  testBackupDestination,
} from "./backupClient";

afterEach(() => {
  vi.restoreAllMocks();
  sessionStorage.clear();
});

describe("backup management client", () => {
  it("gives mounted-path guidance for Windows and macOS", () => {
    expect(platformPathGuidance("Windows NT 10.0")).toContain("D:\\Farm Backups");
    expect(platformPathGuidance("Macintosh")).toContain("/Volumes/Farm Backups");
  });

  it("identifies only unfinished runs as active", () => {
    const run = { status: "verifying" } as Parameters<typeof activeBackup>[0];
    expect(activeBackup(run)).toBe(true);
    expect(activeBackup({ ...run, status: "interrupted" })).toBe(false);
    expect(activeBackup({ ...run, status: "complete" })).toBe(false);
  });

  it("uses stable encoded routes for test, create, and cancel", async () => {
    sessionStorage.setItem("hearthland.auth.token.v1", "session-token");
    const fetchMock = vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: "destination:test" }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ backupId: "backup:test" }), { status: 201 }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));

    await testBackupDestination("destination:test/share");
    await createFullBackup("backup:test", "destination:test", "correct horse battery staple");
    await cancelBackup("backup:test");

    expect(fetchMock.mock.calls[0][0]).toBe("/api/backup-destinations/destination%3Atest%2Fshare/test");
    expect(fetchMock.mock.calls[1][1]).toMatchObject({
      method: "POST",
      body: JSON.stringify({ runId: "backup:test", destinationId: "destination:test", passphrase: "correct horse battery staple" }),
    });
    expect(fetchMock.mock.calls[2][0]).toBe("/api/backups/backup%3Atest/cancel");
    expect(fetchMock.mock.calls.every(([, init]) =>
      (init?.headers as Record<string, string>).Authorization === "Bearer session-token"
    )).toBe(true);
  });

  it("keeps restore preview, apply, and rollback as separate confirmed operations", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response(JSON.stringify({ restoreId: "restore:test" }), { status: 201 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ restoreId: "restore:test", status: "complete" }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ restoreId: "restore:test", status: "rolled-back" }), { status: 200 }));
    await previewRestore({
      archivePath: "D:\\backup.age", passphrase: "correct horse battery staple",
      mode: "selected", selectedOwners: ["tasks"],
    });
    await applyRestore("restore:test", {
      passphrase: "correct horse battery staple", safetyDestinationId: "destination:safe",
      confirmation: "backup:test", resolutions: { "record:one": "keep-current" },
    });
    await rollbackRestore("restore:test", "correct horse battery staple");
    expect(fetchMock.mock.calls.map(call => call[0])).toEqual([
      "/api/restores/preview",
      "/api/restores/restore%3Atest/apply",
      "/api/restores/restore%3Atest/rollback",
    ]);
    expect(fetchMock.mock.calls[2][1]?.body).toBe(JSON.stringify({
      passphrase: "correct horse battery staple", confirmation: "ROLLBACK restore:test",
    }));
  });

  it("uses manager-only operation routes without sending backup credentials", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response("[]", { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ operationId: "maintenance:test", actions: [], reclaimBytes: 0 }), { status: 201 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ format: "homestead-support-bundle.v1" }), { status: 200 }));
    await evaluateBackupPolicies();
    await previewBackupRepair();
    await createSupportBundle();
    expect(fetchMock.mock.calls.map(call => call[0])).toEqual([
      "/api/backup-policies/evaluate", "/api/backup-repair/preview", "/api/backup-support-bundle",
    ]);
    expect(fetchMock.mock.calls.map(call => call[1]?.body)).toEqual([undefined, undefined, undefined]);
  });
});
