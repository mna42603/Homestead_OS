import { useEffect, useRef, useState } from "react";
import { Download, FileUp, LoaderCircle } from "lucide-react";
import { localApiBlob, localApiRequest } from "./localApi";
import { uploadSharedDocument, type SharedDocument } from "./documentClient";

export function DocumentLinksPanel({ owner, recordId, category, restricted = false }: { owner: string; recordId: string; category: string; restricted?: boolean }) {
  const [items, setItems] = useState<SharedDocument[]>([]), [working, setWorking] = useState(false), [message, setMessage] = useState("");
  const [loadError, setLoadError] = useState("");
  const selectedScope = useRef("");
  const scope = JSON.stringify([owner, recordId]);
  selectedScope.current = scope;
  const generation = useRef(0);
  const refresh = () => {
    if (selectedScope.current !== scope) return Promise.resolve();
    const request = ++generation.current;
    return localApiRequest<SharedDocument[]>(`/api/documents?owner=${encodeURIComponent(owner)}&record_id=${encodeURIComponent(recordId)}`).then(next => { if (selectedScope.current === scope && request === generation.current) { setItems(next); setLoadError(""); } }).catch(() => { if (selectedScope.current === scope && request === generation.current) { setItems([]); setLoadError("Documents could not be loaded. Check the local service and retry."); } });
  };
  useEffect(() => { setItems([]); setLoadError(""); void refresh(); return () => { generation.current++; }; }, [owner, recordId]);
  async function upload(file?: File) {
    if (!file) return;
    setWorking(true); setMessage("");
    try { await uploadSharedDocument({ owner, recordId, file, category, privacyClass: restricted ? "restricted" : "household" }); await refresh(); setMessage("Original stored with this record."); }
    catch (error) { setMessage(error instanceof Error ? error.message : "The document could not be stored."); }
    finally { setWorking(false); }
  }
  async function download(item: SharedDocument) {
    try { const blob = await localApiBlob(`/api/documents/${encodeURIComponent(item.id)}`); const url = URL.createObjectURL(blob), link = document.createElement("a"); link.href = url; link.download = item.fileName; link.click(); URL.revokeObjectURL(url); }
    catch { setMessage("This original is unavailable or no longer authorized."); }
  }
  return <section className="asset-placeholders document-links"><h4>Documents & evidence</h4><p>Originals stay in the local shared document authority and are permission-checked before download.</p><label className="upload-logo"><FileUp />{working ? "Storing original…" : "Upload original"}<input type="file" accept="image/png,image/jpeg,application/pdf,text/plain" capture="environment" disabled={working} onChange={event => void upload(event.target.files?.[0])} /></label>{working && <LoaderCircle className="spin" />}{items.length ? <ul>{items.map(item => <li key={item.id}><span>{item.fileName} · {Math.ceil(item.byteLength / 1024)} KB</span><button type="button" onClick={() => void download(item)}><Download />Download</button></li>)}</ul> : loadError ? <span role="status">{loadError}<button type="button" onClick={() => void refresh()}>Retry documents</button></span> : <small>No shared originals linked.</small>}{message && <small role="status">{message}</small>}</section>;
}
