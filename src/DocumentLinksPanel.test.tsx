// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
const request = vi.hoisted(() => vi.fn());
vi.mock("./localApi", () => ({ localApiRequest: request, localApiBlob: vi.fn() }));
import { DocumentLinksPanel } from "./DocumentLinksPanel";
it("does not display the previous asset's late response after selecting another asset", async () => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  let finish!: (items: unknown[]) => void;
  request.mockReset().mockImplementationOnce(() => new Promise(resolve => { finish = resolve; })).mockResolvedValue([{ id: "doc:b", fileName: "Current asset.txt", byteLength: 12 }]);
  const host = document.createElement("div"), root = createRoot(host);
  try {
    await act(async () => root.render(<DocumentLinksPanel owner="property" recordId="asset:a" category="evidence" />));
    await act(async () => root.render(<DocumentLinksPanel owner="property" recordId="asset:b" category="evidence" />));
    await act(async () => finish([{ id: "doc:a", fileName: "Previous asset.txt", byteLength: 12 }]));
    expect(host.textContent).toContain("Current asset.txt");
    expect(host.textContent).not.toContain("Previous asset.txt");
  } finally { await act(async () => root.unmount()); }
});
it("filters documents by the selected record and distinguishes an outage from an empty list", async () => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  request.mockReset().mockRejectedValueOnce(new Error("Service unavailable")).mockResolvedValue([]);
  const host = document.createElement("div"), root = createRoot(host);
  try {
    await act(async () => root.render(<DocumentLinksPanel owner="property" recordId="asset:synthetic" category="evidence" />));
    expect(request).toHaveBeenCalledWith("/api/documents?owner=property&record_id=asset%3Asynthetic");
    expect(host.textContent).toContain("Documents could not be loaded");
    expect(host.textContent).not.toContain("No shared originals linked");
    await act(async () => [...host.querySelectorAll("button")].find(button => button.textContent === "Retry documents")!.click());
    expect(host.textContent).toContain("No shared originals linked");
  } finally { await act(async () => root.unmount()); }
});
