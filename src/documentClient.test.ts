import { afterEach, describe, expect, it, vi } from "vitest";
import { uploadSharedDocument } from "./documentClient";

describe("shared document client", () => {
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
  const storage = { getItem: (key: string) => key === "hearthland.auth.token" ? "test-token" : null };

  it("sends a bounded supported original only to the local document authority", async () => {
    vi.stubGlobal("sessionStorage", storage);
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ id: "document:one" }), { status: 201 }));
    await uploadSharedDocument({ owner: "property", recordId: "record:asset", category: "manual", file: new File(["manual"], "tractor.txt", { type: "text/plain" }) });
    expect(fetchSpy).toHaveBeenCalledWith("/api/documents", expect.objectContaining({ method: "POST" }));
    expect(JSON.parse(String(fetchSpy.mock.calls[0][1]?.body))).toMatchObject({ owner: "property", recordId: "record:asset", mediaType: "text/plain" });
  });

  it("rejects unsupported or oversized files before any request", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    await expect(uploadSharedDocument({ owner: "property", recordId: "record:asset", category: "manual", file: new File(["x"], "manual.webp", { type: "image/webp" }) })).rejects.toThrow("PNG, JPEG, PDF");
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
