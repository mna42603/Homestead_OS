import { readdir, readFile, writeFile, unlink, realpath } from "node:fs/promises";
import { join, resolve, relative, extname } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const COMPRESSIBLE = new Set([".js", ".css", ".svg", ".json", ".html"]);

// Public build assets only. Farm records and authenticated responses never pass here.
export async function precompressUi(directory) {
  let files = 0, originalBytes = 0, gzipBytes = 0, skipped = 0;
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (entry.isSymbolicLink()) throw new Error("UI build must not contain symbolic links.");
    if (entry.name.startsWith(".")) continue;
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      const child = await precompressUi(path);
      files += child.files;
      originalBytes += child.originalBytes;
      gzipBytes += child.gzipBytes;
      skipped += child.skipped;
    } else if (entry.isFile() && COMPRESSIBLE.has(extname(entry.name))) {
      const original = await readFile(path);
      // Fixed mtime keeps repeated packaging runs byte-identical.
      const compressed = gzipSync(original, { level: 9, mtime: 0 });
      const sidecar = path + ".gz";
      if (compressed.length < original.length) {
        await writeFile(sidecar, compressed);
        files++;
        originalBytes += original.length;
        gzipBytes += compressed.length;
      } else {
        skipped++;
        await unlink(sidecar).catch((error) => {
          if (error?.code !== "ENOENT") throw error;
        });
      }
    }
  }
  return { files, originalBytes, gzipBytes, skipped };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const repo = await realpath(fileURLToPath(new URL("../", import.meta.url)));
  const target = await realpath(resolve(repo, process.argv[2] ?? "dist"));
  const within = relative(repo, target).replaceAll("\\", "/");
  if (!(within === "dist" || within.startsWith("artifacts/"))) throw new Error("Compress only dist or a build directory under artifacts.");
  console.log(JSON.stringify({ precompressedUi: await precompressUi(target) }));
}
