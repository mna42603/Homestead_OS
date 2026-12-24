import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, readFile, readdir, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { precompressUi } from "./precompress-ui.mjs";

function gzipMtime(buffer) {
  return buffer.readUInt32LE(4);
}

test("public assets round-trip deterministically without replacing originals or binary files", async () => {
  const root = await mkdtemp(join(tmpdir(), "homestead-ui-compression-"));
  try {
    await mkdir(join(root, "assets"));
    await mkdir(join(root, ".vite"));
    const code = 'console.log("synthetic application");'.repeat(100);
    await writeFile(join(root, "assets", "app-12345678.js"), code);
    const html = `<main>${"Synthetic homestead shell for compression checks. ".repeat(20)}</main>`;
    await writeFile(join(root, "index.html"), html);
    await writeFile(join(root, "tiny.json"), "{}");
    await writeFile(join(root, "image.png"), Buffer.from([1, 2, 3]));
    await writeFile(join(root, ".vite", "manifest.json"), '{"file":"assets/app-12345678.js"}');
    const first = await precompressUi(root);
    assert.equal(first.files, 2);
    assert.ok(first.gzipBytes < first.originalBytes);
    assert.ok(first.skipped >= 1);
    const gzip = await readFile(join(root, "assets", "app-12345678.js.gz"));
    assert.equal(gzipMtime(gzip), 0);
    assert.equal(gunzipSync(gzip).toString(), code);
    assert.equal(await readFile(join(root, "assets", "app-12345678.js"), "utf8"), code);
    const htmlGzip = await readFile(join(root, "index.html.gz"));
    assert.equal(gzipMtime(htmlGzip), 0);
    assert.equal(gunzipSync(htmlGzip).toString(), html);
    await assert.rejects(() => stat(join(root, "tiny.json.gz")), { code: "ENOENT" });
    await assert.rejects(() => stat(join(root, ".vite", "manifest.json.gz")), { code: "ENOENT" });
    assert.deepEqual((await readdir(root)).sort(), [".vite", "assets", "image.png", "index.html", "index.html.gz", "tiny.json"]);
    const second = await precompressUi(root);
    assert.deepEqual(second, first);
    assert.deepEqual(await readFile(join(root, "assets", "app-12345678.js.gz")), gzip);
    assert.deepEqual(await readFile(join(root, "index.html.gz")), htmlGzip);
  } finally { await rm(root, { recursive: true, force: true }); }
});
