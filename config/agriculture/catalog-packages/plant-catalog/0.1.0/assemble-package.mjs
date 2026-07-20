import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url));
const manifest = JSON.parse(
  fs.readFileSync(path.join(root, "package-manifest.json"), "utf8"),
);

function sha256(buffer) {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

const chunks = manifest.segments.map((segment) => {
  const segmentPath = path.join(root, segment.path);
  let chunk;

  if (segment.encoding === "binary") {
    chunk = fs.readFileSync(segmentPath);
  } else if (segment.encoding === "json-byte-array") {
    const parsed = JSON.parse(fs.readFileSync(segmentPath, "utf8"));
    chunk = Buffer.from(parsed.bytes);
  } else {
    throw new Error(`Unsupported segment encoding: ${segment.encoding}`);
  }

  if (chunk.length !== segment.length) {
    throw new Error(
      `${segment.path}: expected ${segment.length} bytes, received ${chunk.length}`,
    );
  }

  const segmentHash = sha256(chunk);
  if (segmentHash !== segment.sha256) {
    throw new Error(
      `${segment.path}: SHA-256 mismatch; expected ${segment.sha256}, received ${segmentHash}`,
    );
  }

  return chunk;
});

const archive = Buffer.concat(chunks);
if (archive.length !== manifest.archiveSizeBytes) {
  throw new Error(
    `Archive size mismatch; expected ${manifest.archiveSizeBytes}, received ${archive.length}`,
  );
}

const archiveHash = sha256(archive);
if (archiveHash !== manifest.archiveSha256) {
  throw new Error(
    `Archive SHA-256 mismatch; expected ${manifest.archiveSha256}, received ${archiveHash}`,
  );
}

const outputPath = path.join(root, manifest.archiveFile);
fs.writeFileSync(outputPath, archive);
console.log(`Wrote ${outputPath}`);
console.log(`SHA-256 ${archiveHash}`);
