import { readdir, readFile, stat } from "node:fs/promises";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const STARTUP_PATTERN = /(?:src|href)="(\/[^"]+)"/g;

async function walk(directory, files = []) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (entry.name.startsWith(".")) continue;
    const path = join(directory, entry.name);
    if (entry.isDirectory()) await walk(path, files);
    else if (entry.isFile() && !entry.name.endsWith(".gz")) files.push(path);
  }
  return files;
}

async function sidecarBytes(path) {
  try {
    return (await stat(path + ".gz")).size;
  } catch (error) {
    if (error?.code === "ENOENT") return null;
    throw error;
  }
}

export async function measureBuildOutput(directory) {
  const files = await walk(directory);
  let originalBytes = 0;
  let gzipBytes = 0;
  let sidecarCount = 0;
  for (const path of files) {
    const size = (await stat(path)).size;
    originalBytes += size;
    const compressed = await sidecarBytes(path);
    if (compressed == null) gzipBytes += size;
    else {
      gzipBytes += compressed;
      sidecarCount++;
    }
  }

  const index = await readFile(join(directory, "index.html"), "utf8");
  const startupPaths = ["/index.html"];
  for (const match of index.matchAll(STARTUP_PATTERN)) startupPaths.push(match[1]);
  const uniqueStartup = [...new Set(startupPaths)];
  let startupOriginal = 0;
  let startupGzip = 0;
  const startup = [];
  for (const url of uniqueStartup) {
    const relativePath = url === "/" ? "index.html" : url.replace(/^\//, "");
    const path = join(directory, relativePath);
    const size = (await stat(path)).size;
    const compressed = (await sidecarBytes(path)) ?? size;
    startupOriginal += size;
    startupGzip += compressed;
    startup.push({ url, originalBytes: size, gzipBytes: compressed });
  }

  return {
    files: files.length,
    sidecarCount,
    originalBytes,
    gzipBytes,
    startupOriginalBytes: startupOriginal,
    startupGzipBytes: startupGzip,
    startup,
  };
}

export async function measureHttpTransfer(baseUrl) {
  const started = performance.now();
  const identity = await fetch(new URL("/", baseUrl), { headers: { "Accept-Encoding": "identity" } });
  const html = await identity.text();
  const identityHtmlMs = performance.now() - started;
  const assetUrls = ["/index.html", ...[...html.matchAll(STARTUP_PATTERN)].map((match) => match[1])];
  const unique = [...new Set(assetUrls)];

  async function collect(encoding) {
    const entries = [];
    const begin = performance.now();
    for (const url of unique) {
      const response = await fetch(new URL(url, baseUrl), {
        headers: encoding ? { "Accept-Encoding": encoding } : {},
      });
      const body = Buffer.from(await response.arrayBuffer());
      const contentLength = Number(response.headers.get("content-length") ?? body.length);
      entries.push({
        url,
        status: response.status,
        contentEncoding: response.headers.get("content-encoding"),
        cacheControl: response.headers.get("cache-control"),
        contentLength,
        // Node fetch decompresses gzip bodies; Content-Length is the wire size.
        transferBytes: contentLength,
        decodedBytes: body.length,
        etag: response.headers.get("etag"),
        lastModified: response.headers.get("last-modified"),
      });
    }
    return { elapsedMs: performance.now() - begin, entries };
  }

  const coldIdentity = await collect("identity");
  const coldGzip = await collect("gzip");
  const warm = [];
  const warmBegin = performance.now();
    for (const entry of coldGzip.entries) {
      const validators = {};
      if (entry.etag) validators["If-None-Match"] = entry.etag;
      if (entry.lastModified) validators["If-Modified-Since"] = entry.lastModified;
      if (!entry.etag && !entry.lastModified) {
        warm.push({ url: entry.url, status: null, transferBytes: entry.transferBytes, revalidated: false });
        continue;
      }
      const response = await fetch(new URL(entry.url, baseUrl), {
        headers: { "Accept-Encoding": "gzip", ...validators },
      });
      const body = Buffer.from(await response.arrayBuffer());
      warm.push({
        url: entry.url,
        status: response.status,
        transferBytes: body.length,
        cacheControl: response.headers.get("cache-control"),
        revalidated: response.status === 304,
      });
    }

  return {
    identityHtmlMs,
    coldIdentityBytes: coldIdentity.entries.reduce((sum, entry) => sum + entry.transferBytes, 0),
    coldGzipBytes: coldGzip.entries.reduce((sum, entry) => sum + entry.transferBytes, 0),
    coldIdentityMs: coldIdentity.elapsedMs,
    coldGzipMs: coldGzip.elapsedMs,
    warmBytes: warm.reduce((sum, entry) => sum + entry.transferBytes, 0),
    warmMs: performance.now() - warmBegin,
    coldIdentity: coldIdentity.entries,
    coldGzip: coldGzip.entries,
    warm,
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const directory = process.argv[2] ?? "dist";
  const build = await measureBuildOutput(directory);
  const httpUrl = process.env.HOMESTEAD_MEASURE_URL;
  const http = httpUrl ? await measureHttpTransfer(httpUrl) : null;
  const syntheticGzip = gzipSync(Buffer.from("synthetic"), { level: 9, mtime: 0 });
  console.log(JSON.stringify({
    directory: relative(process.cwd(), directory) || directory,
    build,
    http,
    deterministicGzipHeaderMtime: syntheticGzip.readUInt32LE(4),
  }, null, 2));
}
