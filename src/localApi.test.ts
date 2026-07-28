import { afterEach, describe, expect, it, vi } from "vitest";
import { localApiRequest } from "./localApi";

describe("local API session boundary", () => {
  afterEach(() => vi.restoreAllMocks());

  it("rejects a non-API path before a browser token can be sent", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    await expect(localApiRequest("https://example.invalid/steal")).rejects.toThrow("path is invalid");
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
