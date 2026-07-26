// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LocalApiError, localApiRequest } from "./localApi";

describe("localApiRequest", () => {
  beforeEach(() => sessionStorage.clear());

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("returns a clear recovery error when the local service never responds", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", vi.fn((_path: string, init?: RequestInit) => new Promise((_, reject) => {
      init?.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
    })));

    const result = expect(localApiRequest("/api/auth/bootstrap-status")).rejects.toThrow("did not respond");
    await vi.advanceTimersByTimeAsync(10_000);
    await result;
  });

  it("retains an unauthorized response so callers can return to sign-in", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: "Sign in to continue." }), { status: 401 })));

    await expect(localApiRequest("/api/auth/me")).rejects.toMatchObject({
      name: "LocalApiError",
      status: 401,
    } satisfies Partial<LocalApiError>);
  });
});