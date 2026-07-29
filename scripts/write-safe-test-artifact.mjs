import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const [inputPath, outputPath] = process.argv.slice(2);
if (!inputPath || !outputPath) throw new Error("Expected an input report and output summary path.");

const report = existsSync(inputPath) ? readFileSync(inputPath, "utf8") : "";
const count = (pattern) => (report.match(pattern) ?? []).length;
const suites = count(/<testsuite\b/g);
const tests = count(/<testcase\b/g);
const failures = count(/<failure\b/g);
const errors = count(/<error\b/g);
const status = report ? (failures || errors ? "failed" : "completed") : "report-unavailable";

mkdirSync(dirname(outputPath), { recursive: true });
writeFileSync(outputPath, [
  "Homestead OS critical journey failure summary",
  `status=${status}`,
  `suites=${suites}`,
  `tests=${tests}`,
  `failures=${failures}`,
  `errors=${errors}`,
  "This summary intentionally omits test names, assertion text, request payloads, local paths, and credentials.",
  "Use the protected CI log for authorized investigation.",
  "",
].join("\n"), "utf8");