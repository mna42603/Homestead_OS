import { useState } from "react";
import type { ReceiptRecord } from "./assetStorage";
import { uploadSharedDocument } from "./documentClient";
import { loadOriginalDocument } from "./documentStorage";

export function ReceiptOriginalsPanel({ receipt }: { receipt: ReceiptRecord }) {
  const [message, setMessage] = useState("");
  const [working, setWorking] = useState(false);
  async function restore(original: ReceiptRecord["originals"][number], file?: File) {
    if (!file) return;
    setWorking(true); setMessage("");
    try {
      if (file.name !== original.name || file.size !== original.size || file.type !== original.type) throw new Error("Choose the original file with the recorded name, type, and size.");
      if (await loadOriginalDocument(original.id)) throw new Error("This original is already available; it has not been replaced.");
      await uploadSharedDocument({ id: original.id, owner: "accounting", recordId: receipt.id, file, category: "receipt", privacyClass: "restricted", sourceDate: receipt.confirmed.date });
      setMessage("Missing receipt original stored. The expense and review history are unchanged.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "The original could not be stored."); }
    finally { setWorking(false); }
  }
  async function download(original: ReceiptRecord["originals"][number]) {
    try {
      const blob = await loadOriginalDocument(original.id);
      if (!blob) throw new Error("Original unavailable. Select the recorded original file to restore its evidence.");
      const url = URL.createObjectURL(blob), link = document.createElement("a");
      link.href = url; link.download = original.name; link.click(); URL.revokeObjectURL(url);
    } catch (error) { setMessage(error instanceof Error ? error.message : "Original unavailable."); }
  }
  return <details><summary>Receipt originals</summary>{receipt.originals.map(original => <div key={original.id}><span>{original.name}</span><button type="button" onClick={() => void download(original)}>Download receipt original</button><label>Restore missing original<input type="file" accept="application/pdf,image/png,image/jpeg" disabled={working} onChange={event => void restore(original, event.target.files?.[0])}/></label></div>)}{message && <p role="status">{message}</p>}</details>;
}
