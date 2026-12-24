import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { measureBuildOutput } from "./measure-ui-transfer.mjs";

test("synthetic build output reports cold identity and gzip startup bytes", async () => {
  const root = await mkdtemp(join(tmpdir(), "homestead-ui-measure-"));
  try {
    await mkdir(join(root, "assets"));
    const js = 'console.log("synthetic startup");'.repeat(40);
    const css = "body{color:#123}".repeat(40);
    await writeFile(join(root, "assets", "index-Abcd1234.js"), js);
    await writeFile(join(root, "assets", "index-Abcd1234.js.gz"), gzipSync(js, { level: 9, mtime: 0 }));
    await writeFile(join(root, "assets", "index-Efgh5678.css"), css);
    await writeFile(join(root, "assets", "index-Efgh5678.css.gz"), gzipSync(css, { level: 9, mtime: 0 }));
    await writeFile(
      join(root, "index.html"),
      '<script type="module" src="/assets/index-Abcd1234.js"></script><link rel="stylesheet" href="/assets/index-Efgh5678.css">',
    );
    const measured = await measureBuildOutput(root);
    assert.equal(measured.sidecarCount, 2);
    assert.ok(measured.startupGzipBytes < measured.startupOriginalBytes);
    assert.ok(measured.gzipBytes < measured.originalBytes);
    assert.equal(measured.startup.length, 3);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
