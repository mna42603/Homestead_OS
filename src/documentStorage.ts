import { localApiBlob } from "./localApi";

/** Originals are owned by the local document authority, never browser storage. */
export async function saveOriginalDocument(_id: string, _file: File): Promise<void> {
  throw new Error("Upload originals through the local Documents service.");
}
export async function loadOriginalDocument(id: string): Promise<Blob | undefined> {
  try { return await localApiBlob("/api/documents/" + encodeURIComponent(id)); }
  catch { return undefined; }
}