import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReceiptRecord } from "./assetStorage";
const state = vi.hoisted(() => ({ receipts: [] as ReceiptRecord[], uploaded: [] as unknown[], fail: false }));
vi.mock("./assetStorage", () => ({ loadReceipts: () => state.receipts, saveReceipts: (items: ReceiptRecord[]) => { state.receipts = items; } }));
vi.mock("./financialAssetLinks", () => ({ saveReceiptIfUnique: (receipt: ReceiptRecord) => { state.receipts.push(receipt); return { ok: true, value: receipt }; } }));
vi.mock("./dataPlatformRuntime", () => ({ productionDataPlatform: { flush: vi.fn(async () => {}) } }));
vi.mock("./localApi", () => ({ localApiRequest: vi.fn(async () => []) }));
vi.mock("./documentClient", () => ({ uploadSharedDocument: vi.fn(async (input: unknown) => { if (state.fail) throw new Error("Upload interrupted"); state.uploaded.push(input); }) }));
import { saveReceiptWithOriginals } from "./receiptOriginals";
import { localApiRequest } from "./localApi";
const file = () => new File(["%PDF-1.4 synthetic"], "receipt.pdf", { type: "application/pdf" });
function receipt(): ReceiptRecord {
  return { id: "receipt:qa", status: "confirmed", confirmedAt: "2026-09-17", confirmed: { date: "2026-09-17" }, originals: [{ id: "document:qa", name: "receipt.pdf", type: "application/pdf", size: file().size }] } as ReceiptRecord;
}
beforeEach(() => { state.receipts = []; state.uploaded = []; state.fail = false; vi.mocked(localApiRequest).mockResolvedValue([]); });
describe("receipt original durability", () => {
  it("uploads restricted accounting evidence before confirming the receipt", async () => {
    await saveReceiptWithOriginals(receipt(), [file()]);
    expect(state.uploaded).toEqual([expect.objectContaining({ id: "document:qa", owner: "accounting", recordId: "receipt:qa", privacyClass: "restricted" })]);
    expect(state.receipts[0].status).toBe("confirmed");
  });
  it("leaves interrupted uploads unconfirmed and permits retry without another receipt", async () => {
    state.fail = true;
    await expect(saveReceiptWithOriginals(receipt(), [file()])).rejects.toThrow("Upload interrupted");
    expect(state.receipts[0].status).toBe("needs-review");
    expect(state.receipts[0].confirmedAt).toBeNull();
    state.fail = false;
    await saveReceiptWithOriginals(receipt(), [file()]);
    expect(state.receipts).toHaveLength(1);
    expect(state.receipts[0].status).toBe("confirmed");
  });
  it("does not overwrite a confirmed receipt or accept missing originals", async () => {
    await expect(saveReceiptWithOriginals(receipt(), [])).rejects.toThrow("Select the receipt originals");
    expect(state.receipts).toHaveLength(0);
    state.receipts = [receipt()];
    await expect(saveReceiptWithOriginals(receipt(), [file()])).rejects.toThrow("already confirmed");
  });
  it("rejects a different original on retry", async () => {
    state.receipts = [{ ...receipt(), status: "needs-review" }];
    vi.mocked(localApiRequest).mockResolvedValue([{ id: "document:qa", contentHash: "wrong" }]);
    await expect(saveReceiptWithOriginals(receipt(), [file()])).rejects.toThrow("does not match");
    expect(state.receipts[0].status).toBe("needs-review");
  });
});
