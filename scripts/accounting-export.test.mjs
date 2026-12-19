// @vitest-environment jsdom
import { Blob as NodeBlob, Buffer } from "node:buffer";
import { createHash, webcrypto } from "node:crypto";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import JSZip from "jszip";
import { generateAccountingPackage, loadPackageHistory } from "../src/accountingExport";

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); vi.stubGlobal("Blob", NodeBlob); vi.stubGlobal("crypto", webcrypto); });
afterEach(() => vi.unstubAllGlobals());
const input = { year: 2026, notes: "Synthetic export verification", assets: [], expenses: [], receipts: [] };

it("exports traceable files whose hashes and byte counts match the manifest", async () => {
  const stages = [];
  const result = await generateAccountingPackage(input, { onProgress: progress => stages.push(progress.stage) });
  const zip = await JSZip.loadAsync(Buffer.from(await result.blob.arrayBuffer()));
  for (const file of result.manifest.files) {
    const data = await zip.file(file.path).async("uint8array");
    expect(data.byteLength).toBe(file.bytes);
    expect(createHash("sha256").update(data).digest("hex")).toBe(file.sha256);
  }
  expect(JSON.parse(await zip.file("package-manifest.json").async("string"))).toEqual(result.manifest);
  expect(loadPackageHistory()).toHaveLength(1);
  expect(stages).toContain("Preparing CSV");
  expect(stages).toContain("Building ZIP");
});

it("cancels report preparation without finalizing a package or superseding prior history", async () => {
  const original = await generateAccountingPackage(input);
  const before = loadPackageHistory();
  const controller = new AbortController();
  await expect(generateAccountingPackage({ ...input, supersedesPackageId: original.manifest.packageId }, {
    signal: controller.signal,
    onProgress: progress => { if (progress.stage === "Expense Detail") controller.abort(); },
  })).rejects.toMatchObject({ name: "AbortError" });
  expect(loadPackageHistory()).toEqual(before);
});
