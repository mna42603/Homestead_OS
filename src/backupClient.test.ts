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
  applyRemoteRetention,
  listRemoteDestinations,
  previewRemoteRetention,
  saveRemoteDestination,
  testRemoteDestination,
  uploadRemoteBackup,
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
      .mockResolvedValueOnce(new Response(JSON.stringify({ format: "homestead-support-bundle.v2" }), { status: 200 }));
    await evaluateBackupPolicies();
    await previewBackupRepair();
    await createSupportBundle({ categories: ["system-health"], supportCaseId: "CASE-42" });
    expect(fetchMock.mock.calls.map(call => call[0])).toEqual([
      "/api/backup-policies/evaluate", "/api/backup-repair/preview", "/api/backup-support-bundle",
    ]);
    expect(fetchMock.mock.calls.map(call => call[1]?.body)).toEqual([undefined, undefined, JSON.stringify({ categories: ["system-health"], supportCaseId: "CASE-42" })]);
  });

  it("reports a clear local-service error when an API route returns HTML", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("<!doctype html><title>Homestead</title>", {
      status: 200,
      headers: { "content-type": "text/html" },
    }));

    await expect(listRemoteDestinations()).rejects.toThrow(
      "The local service returned an unexpected response. Confirm that it is running and reachable."
    );
  });

  it("sends remote credentials only while saving a destination", async () => {
    const destination = {
      id: "remote:test", farmContextId: "farm:test", label: "Remote", adapter: "s3-compatible",
      endpoint: "https://objects.example.test", region: "test-1", bucket: "farm-backups",
      prefix: "homestead/backups", status: "available", lastCheckedAt: null,
      lastErrorCode: null, createdAt: "2026-07-20T00:00:00Z", updatedAt: "2026-07-20T00:00:00Z",
    };
    const plan = {
      operationId: "remote-retention:test", destinationId: "remote:test",
      keep: ["homestead/backups/new.age"], prune: ["homestead/backups/old.age"],
    };
    const fetchMock = vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response("[]", { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(destination), { status: 201 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(destination), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        uploadId: "remote-upload:test", objectKey: "homestead/backups/backup.age",
        status: "complete", resumedParts: 1, uploadedParts: 2, verifiedSha256: "abc",
      }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(plan), { status: 201 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(plan), { status: 200 }));

    await listRemoteDestinations();
    await saveRemoteDestination({
      label: "Remote", endpoint: "https://objects.example.test", region: "test-1",
      bucket: "farm-backups", prefix: "homestead/backups",
      accessKeyId: "ACCESS", secretAccessKey: "secret-value",
    });
    await testRemoteDestination("remote:test");
    await uploadRemoteBackup("remote:test", "backup:test");
    const preview = await previewRemoteRetention("remote:test", 5);
    await applyRemoteRetention(preview);

    expect(fetchMock.mock.calls.map(call => call[0])).toEqual([
      "/api/remote-backup-destinations",
      "/api/remote-backup-destinations",
      "/api/remote-backup-destinations/remote%3Atest/test",
      "/api/remote-backup-destinations/remote%3Atest/upload",
      "/api/remote-backup-destinations/remote%3Atest/retention/preview",
      "/api/remote-backup-retention/remote-retention%3Atest/apply",
    ]);
    expect(fetchMock.mock.calls[1][1]?.body).toContain("secret-value");
    expect(fetchMock.mock.calls[3][1]?.body).toBe(JSON.stringify({ backupRunId: "backup:test" }));
    expect(fetchMock.mock.calls[4][1]?.body).toBe(JSON.stringify({ keepLast: 5 }));
    expect(fetchMock.mock.calls[5][1]?.body).toBe(JSON.stringify({
      confirmation: "DELETE REMOTE remote-retention:test",
    }));
    expect(fetchMock.mock.calls.slice(2).every(([, init]) =>
      !String(init?.body ?? "").includes("secret-value")
    )).toBe(true);
  });
});
