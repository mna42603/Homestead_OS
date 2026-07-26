import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

const root = join(process.cwd(), "src");
const approvedFetchCallers = new Set([
  "application/externalAdapters.ts",
  "localApi.ts",
]);
const files = [];
function visit(directory) {
  for (const entry of readdirSync(directory, { withFileTypes:true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) visit(path);
    else if (/\.(ts|tsx)$/.test(entry.name) && !/\.test\.(ts|tsx)$/.test(entry.name)) files.push(path);
  }
}
visit(root);
const violations = files
  .filter((file) => /\bfetch\s*\(/.test(readFileSync(file, "utf8")))
  .map((file) => relative(root, file).replaceAll("\\", "/"))
  .filter((file) => !approvedFetchCallers.has(file));
if (violations.length) {
  throw new Error(`Direct fetch is not permitted outside the adapter boundary: ${violations.join(", ")}`);
}
console.log("Network boundary check passed.");