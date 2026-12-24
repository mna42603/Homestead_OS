// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { RETIRED_BROWSER_SOURCES_KEY } from "./dataPlatform";
import { DataPlatformRuntime } from "./dataPlatformRuntime";
import { LocalApiError } from "./localApi";
import {
  COMPATIBILITY_FALLBACK_KEY,
  isLocalApiUnreachable,
  isTransientBackendFailure,
  shouldSkipFallbackReimport,
} from "./startupCompatibility";

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe("startup compatibility fallback", () => {
  it("falls back only for a genuine unreachable connection", () => {
    expect(isLocalApiUnreachable(new TypeError("Failed to fetch"))).toBe(true);
    expect(isLocalApiUnreachable(new LocalApiError("offline"))).toBe(true);
    expect(isLocalApiUnreachable(new LocalApiError("nope", 401))).toBe(false);
    expect(isLocalApiUnreachable(new LocalApiError("nope", 403))).toBe(false);
    expect(isLocalApiUnreachable(new LocalApiError("nope", 500))).toBe(false);
    expect(isLocalApiUnreachable(new LocalApiError("The local service returned an unexpected response.", undefined, "invalid-response"))).toBe(false);
    expect(isLocalApiUnreachable(new LocalApiError("The local service did not respond.", undefined, "timeout"))).toBe(false);
    expect(isLocalApiUnreachable(new DOMException("The request was cancelled.", "AbortError"))).toBe(false);
  });

  it("treats restart downtime, timeouts, and 5xx responses as transient backend failures", () => {
    expect(isTransientBackendFailure(new TypeError("Failed to fetch"))).toBe(true);
    expect(isTransientBackendFailure(new LocalApiError("offline"))).toBe(true);
    expect(isTransientBackendFailure(new LocalApiError("unavailable", 503))).toBe(true);
    expect(isTransientBackendFailure(new LocalApiError("The local service did not respond.", undefined, "timeout"))).toBe(true);
    expect(isTransientBackendFailure(new LocalApiError("nope", 401))).toBe(false);
    expect(isTransientBackendFailure(new LocalApiError("nope", 403))).toBe(false);
  });

  it("skips fallback reimport when an authoritative retired ledger already exists", async () => {
    localStorage.setItem(COMPATIBILITY_FALLBACK_KEY, "1");
    localStorage.setItem(RETIRED_BROWSER_SOURCES_KEY, JSON.stringify({ "homestead.livestock.animals.full": "abc" }));
    localStorage.setItem("homestead.livestock.animals.full", JSON.stringify([{ id: "fallback-edit", name: "Browser only" }]));
    expect(shouldSkipFallbackReimport(localStorage)).toBe(true);

    const migrate = vi.fn();
    const runtime = new DataPlatformRuntime({
      context: async () => ({ installationId: "install:1", farmContextId: "farm:home" }),
      list: async () => ({ items: [], nextCursor: null, limit: 500 }),
      transact: async () => ({ operationId: "op", records: [], replayed: false }),
      migrate,
    });
    await runtime.start(localStorage);
    expect(migrate).not.toHaveBeenCalled();
    expect(runtime.state).toBe("authoritative");
    expect(localStorage.getItem(COMPATIBILITY_FALLBACK_KEY)).toBeNull();
  });

  it("skips fallback reimport on a fresh install with no retired-source ledger", async () => {
    localStorage.setItem(COMPATIBILITY_FALLBACK_KEY, "1");
    localStorage.setItem("homestead.livestock.animals.full", JSON.stringify([{ id: "fallback-edit", name: "Browser only" }]));
    expect(localStorage.getItem(RETIRED_BROWSER_SOURCES_KEY)).toBeNull();
    expect(shouldSkipFallbackReimport(localStorage)).toBe(true);

    const migrate = vi.fn();
    const runtime = new DataPlatformRuntime({
      context: async () => ({ installationId: "install:1", farmContextId: "farm:home" }),
      list: async () => ({ items: [], nextCursor: null, limit: 500 }),
      transact: async () => ({ operationId: "op", records: [], replayed: false }),
      migrate,
    });
    await runtime.start(localStorage);
    expect(migrate).not.toHaveBeenCalled();
    expect(runtime.state).toBe("authoritative");
    expect(localStorage.getItem("homestead.livestock.animals.full")).toContain("fallback-edit");
    expect(localStorage.getItem(COMPATIBILITY_FALLBACK_KEY)).toBeNull();
  });
});
