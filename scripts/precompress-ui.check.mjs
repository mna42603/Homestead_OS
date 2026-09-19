import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { precompressUi } from "./precompress-ui.mjs";

test("public assets round-trip deterministically without replacing originals or binary files", async () => {
  const root = await mkdtemp(join(tmpdir(), "homestead-ui-compression-"));
  try {
    await mkdir(join(root, "assets"));
    const code = 'console.log("synthetic application");'.repeat(100);
    await writeFile(join(root, "assets", "app-12345678.js"), code);
    await writeFile(join(root, "index.html"), "<main>Test</main>");
    await writeFile(join(root, "image.png"), Buffer.from([1, 2, 3]));
    const first = await precompressUi(root);
    assert.equal(first.files, 1);
    assert.ok(first.gzipBytes < first.originalBytes);
    const gzip = await readFile(join(root, "assets", "app-12345678.js.gz"));
    assert.equal(gunzipSync(gzip).toString(), code);
    assert.equal(await readFile(join(root, "assets", "app-12345678.js"), "utf8"), code);
    assert.deepEqual((await readdir(root)).sort(), ["assets", "image.png", "index.html"]);
    assert.deepEqual(await precompressUi(root), first);
    assert.deepEqual(await readFile(join(root, "assets", "app-12345678.js.gz")), gzip);
  } finally { await rm(root, { recursive: true, force: true }); }
});
