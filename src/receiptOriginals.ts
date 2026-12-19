import { loadReceipts, saveReceipts, type ReceiptRecord } from "./assetStorage";
import { saveReceiptIfUnique } from "./financialAssetLinks";
import { productionDataPlatform } from "./dataPlatformRuntime";
import { uploadSharedDocument, type SharedDocument } from "./documentClient";
import { localApiRequest } from "./localApi";

/** Keep incomplete uploads reviewable; confirmation requires every original. */
export async function saveReceiptWithOriginals(receipt: ReceiptRecord, files: File[]) {
  if (files.length !== receipt.originals.length || !files.length) throw new Error("Select the receipt originals again before saving.");
  for (const file of files) {
    if (!["application/pdf", "image/png", "image/jpeg"].includes(file.type) || !file.size || file.size > 700_000) throw new Error("Receipt originals must be PDF, PNG, or JPEG files between 1 byte and 700 KB each.");
  }
  const prior = loadReceipts().find(item => item.id === receipt.id);
  if (prior && prior.status !== "needs-review") throw new Error("This receipt is already confirmed.");
  const staged = { ...receipt, status: "needs-review" as const, confirmedAt: null };
  if (!prior) {
    const result = saveReceiptIfUnique(staged);
    if (!result.ok) throw new Error(result.message);
  } else saveReceipts(loadReceipts().map(item => item.id === receipt.id ? staged : item));
  await productionDataPlatform.flush();
  const existing = await localApiRequest<SharedDocument[]>(`/api/documents?owner=accounting&record_id=${encodeURIComponent(receipt.id)}`);
  for (const [index, original] of receipt.originals.entries()) {
    const file = files[index];
    const hash = [...new Uint8Array(await crypto.subtle.digest("SHA-256", await file.arrayBuffer()))].map(byte => byte.toString(16).padStart(2, "0")).join("");
    const saved = existing.find(item => item.id === original.id);
    if (saved) {
      if (saved.contentHash !== hash) throw new Error("The previously uploaded original does not match this file.");
    } else await uploadSharedDocument({ id: original.id, owner: "accounting", recordId: receipt.id, file, category: "receipt", privacyClass: "restricted", sourceDate: receipt.confirmed.date });
  }
  saveReceipts(loadReceipts().map(item => item.id === receipt.id ? receipt : item));
  await productionDataPlatform.flush();
  return receipt;
}
