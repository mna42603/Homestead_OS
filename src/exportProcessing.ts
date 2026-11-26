import type JSZip from "jszip";

export type ExportProgress = { stage: string; completed: number; total: number };
export type ExportControl = { signal?: AbortSignal; onProgress?: (progress: ExportProgress) => void };

export async function exportCheckpoint(control: ExportControl, stage: string, completed: number, total: number) {
  control.signal?.throwIfAborted();
  control.onProgress?.({ stage, completed, total });
  await new Promise<void>(resolve => setTimeout(resolve, 0));
  control.signal?.throwIfAborted();
}

/** Pausing the ZIP stream stops further work; cancelled exports never produce a download. */
export function generateExportZip(zip: JSZip, control: ExportControl = {}): Promise<Blob> {
  control.signal?.throwIfAborted();
  return new Promise((resolve, reject) => {
    const chunks: ArrayBuffer[] = [];
    const stream = zip.generateInternalStream({ type: "uint8array", streamFiles: true, compression: "DEFLATE", compressionOptions: { level: 6 } });
    let settled = false, lastPercent = -1;
    const cleanup = () => control.signal?.removeEventListener("abort", abort);
    const fail = (error: unknown) => { if (settled) return; settled = true; stream.pause(); chunks.length = 0; cleanup(); reject(error); };
    const abort = () => fail(control.signal?.reason ?? new DOMException("Export cancelled.", "AbortError"));
    control.signal?.addEventListener("abort", abort, { once: true });
    stream.on("data", (data, metadata) => {
      if (settled) return;
      if (control.signal?.aborted) { abort(); return; }
      chunks.push(new Uint8Array(data).buffer);
      const percent = Math.floor(metadata.percent);
      if (percent !== lastPercent) {
        lastPercent = percent;
        try { control.onProgress?.({ stage: "Building ZIP", completed: percent, total: 100 }); }
        catch (error) { fail(error); }
      }
    });
    stream.on("error", fail);
    stream.on("end", () => {
      if (settled) return;
      if (control.signal?.aborted) { abort(); return; }
      settled = true; cleanup();
      const blob = new Blob(chunks, { type: "application/zip" });
      chunks.length = 0; resolve(blob);
    });
    stream.resume();
  });
}
