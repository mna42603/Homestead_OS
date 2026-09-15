// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { hasPendingLocalMutations, localApiRequest } from "./localApi";
import { applyRestore, createFullBackup, previewRestore, rollbackRestore } from "./backupClient";
beforeEach(() => { vi.useFakeTimers(); sessionStorage.clear(); });
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });
function delayedService() {
  const fetch = vi.fn((_path: string, init: RequestInit) => new Promise<Response>((resolve, reject) => {
    const timer = setTimeout(() => resolve(new Response(JSON.stringify({ status: "complete" }))), 15_000);
    init.signal?.addEventListener("abort", () => { clearTimeout(timer); reject(new DOMException("Aborted", "AbortError")); }, { once: true });
  }));
  vi.stubGlobal("fetch", fetch);
  return fetch;
}
it.each([
  ["backup", () => createFullBackup("run:test", "destination:test", "synthetic passphrase")],
  ["preview", () => previewRestore({ archivePath: "synthetic.age", passphrase: "synthetic passphrase", mode: "full", selectedOwners: [] })],
  ["restore", () => applyRestore("restore:test", { passphrase: "synthetic passphrase", safetyDestinationId: "destination:test", confirmation: "backup:test", resolutions: {} })],
  ["rollback", () => rollbackRestore("restore:test", "synthetic passphrase")],
] as const)("waits for a verified %s beyond ten seconds and protects pending work", async (_name, request) => {
  delayedService();
  const result = request();
  expect(hasPendingLocalMutations()).toBe(true);
  await vi.advanceTimersByTimeAsync(11_000);
  expect(hasPendingLocalMutations()).toBe(true);
  await vi.advanceTimersByTimeAsync(4_000);
  expect(await result).toEqual({ status: "complete" });
  expect(hasPendingLocalMutations()).toBe(false);
});
it("keeps a bounded timeout for routine reads", async () => {
  delayedService();
  const result = localApiRequest("/api/backups").catch(error => error);
  await vi.advanceTimersByTimeAsync(10_000);
  expect(await result).toMatchObject({ message: expect.stringContaining("did not respond") });
  expect(hasPendingLocalMutations()).toBe(false);
});
it("does not submit an already-cancelled mutation", async () => {
  const fetch = delayedService(), controller = new AbortController(); controller.abort();
  await expect(localApiRequest("/api/backups", { method: "POST", signal: controller.signal })).rejects.toThrow();
  expect(fetch).not.toHaveBeenCalled(); expect(hasPendingLocalMutations()).toBe(false);
});
it("clears the pending state when the service rejects a mutation", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: "Destination unavailable" }), { status: 409 })));
  await expect(createFullBackup("run:test", "destination:test", "synthetic passphrase")).rejects.toThrow("Destination unavailable");
  expect(hasPendingLocalMutations()).toBe(false);
});
