import { localApiRequest } from "./localApi";

export type SharedDocument = {
  id: string;
  farmContextId: string;
  privacyClass: "household" | "restricted";
  category: string;
  safeCaption: string;
  sourceDate: string | null;
  currentVersion: number;
  status: string;
  fileName: string;
  mediaType: string;
  byteLength: number;
  contentHash: string;
  createdAt: string;
};

const allowed = new Set(["image/png", "image/jpeg", "application/pdf", "text/plain"]);

async function base64(file: Blob): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let text = "";
  for (const byte of bytes) text += String.fromCharCode(byte);
  return btoa(text);
}

export async function uploadSharedDocument(input: {
  id?: string;
  owner: string;
  recordId: string;
  file: File;
  privacyClass?: "household" | "restricted";
  category: string;
  safeCaption?: string;
  sourceDate?: string;
}): Promise<SharedDocument> {
  const mediaType = input.file.type || "text/plain";
  if (!allowed.has(mediaType)) throw new Error("Use a PNG, JPEG, PDF, or UTF-8 text document.");
  if (input.file.size === 0 || input.file.size > 700_000) throw new Error("This V1 document must be between 1 byte and 700 KB.");
  return localApiRequest<SharedDocument>("/api/documents", {
    method: "POST",
    body: JSON.stringify({
      id: input.id ?? `document:${crypto.randomUUID()}`,
      owner: input.owner,
      recordId: input.recordId,
      fileName: input.file.name || "document",
      mediaType,
      contentBase64: await base64(input.file),
      privacyClass: input.privacyClass ?? "household",
      category: input.category,
      safeCaption: input.safeCaption ?? input.file.name,
      sourceDate: input.sourceDate ?? null,
    }),
  });
}

export async function linkSharedDocument(documentId: string, owner: string, recordId: string) {
  return localApiRequest<SharedDocument>(`/api/documents/${encodeURIComponent(documentId)}/links`, {
    method: "POST",
    body: JSON.stringify({ id: `document-link:${crypto.randomUUID()}`, owner, recordId }),
  });
}
