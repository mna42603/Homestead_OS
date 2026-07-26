// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { localApiRequest } from "./localApi";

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
});