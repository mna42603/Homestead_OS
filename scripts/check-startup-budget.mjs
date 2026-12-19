import { readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
const directory = resolve(process.argv[2] ?? "dist");
const manifest = JSON.parse(readFileSync(resolve(directory, ".vite/manifest.json"), "utf8"));
const seen = new Set();
function visit(key) {
  if (seen.has(key)) return;
  if (!manifest[key]) throw new Error(`Missing bundle entry: ${key}`);
  seen.add(key);
  for (const imported of manifest[key].imports ?? []) visit(imported);
}
visit("index.html");
const files = [...new Set([...seen].flatMap(key => [manifest[key].file, ...(manifest[key].css ?? [])]))];
const bytes = files.reduce((sum, file) => sum + statSync(resolve(directory, file)).size, 0);
if (bytes > 350_000) throw new Error(`Startup payload ${bytes} bytes exceeds the 350 KB budget.`);
if ([...seen].some(key => /applicationStartup|PropertyPage|GardenPage|LivestockPage|public-plant-catalog|usda-plant-taxonomy/.test(key))) throw new Error("Module UI or reference catalog is blocking sign-in.");
console.log(JSON.stringify({ startupBytes: bytes, budgetBytes: 350000, files }, null, 2));
