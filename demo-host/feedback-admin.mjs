import { cp, mkdir, readdir, readFile, rm } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = process.env.DEMO_FEEDBACK_PATH || fileURLToPath(new URL("./data/feedback", import.meta.url));
const [command, ...args] = process.argv.slice(2);
const value = (name) => { const index=args.indexOf("--" + name); return index >= 0 ? args[index+1] : null; };
const idPattern = /^FB-\d{8}-[A-F0-9]{10}$/;

async function records() {
  const result = [];
  try {
    for (const month of await readdir(root, { withFileTypes:true })) {
      if (!month.isDirectory() || !/^\d{4}-\d{2}$/.test(month.name)) continue;
      for (const file of await readdir(join(root, month.name))) {
        if (!file.endsWith(".json")) continue;
        const path = join(root, month.name, file);
        const record = JSON.parse(await readFile(path, "utf8"));
        result.push({ path, record });
      }
    }
  } catch (error) {
    if (error?.code !== "ENOENT") throw error;
  }
  return result.sort((a,b) => b.record.receivedAt.localeCompare(a.record.receivedAt));
}

if (command === "list") {
  console.table((await records()).map(({record}) => ({
    feedbackId:record.feedbackId,
    receivedAt:record.receivedAt,
    tester:record.testerAlias,
    page:record.payload?.target?.pageId,
    target:record.payload?.target?.id,
    category:record.payload?.report?.category,
    severity:record.payload?.report?.severity,
    status:record.status,
  })));
} else if (command === "export") {
  const destination = resolve(value("to") || "");
  if (!value("to")) throw new Error("--to is required.");
  await mkdir(dirname(destination), { recursive:true });
  await cp(root, destination, { recursive:true, force:false, errorOnExist:true });
  console.log("Exported feedback inbox to " + destination);
} else if (command === "delete") {
  const id = value("id");
  if (!idPattern.test(id || "")) throw new Error("A valid --id is required.");
  const match = (await records()).find(({record}) => record.feedbackId === id);
  if (!match) throw new Error("Feedback record not found.");
  await rm(match.path, { force:true });
  console.log("Deleted " + basename(match.path));
} else if (command === "purge-before") {
  const before = value("date");
  if (!before || Number.isNaN(Date.parse(before))) throw new Error("A valid --date is required.");
  let removed = 0;
  for (const item of await records()) {
    if (Date.parse(item.record.receivedAt) < Date.parse(before)) {
      await rm(item.path, { force:true });
      removed += 1;
    }
  }
  console.log("Deleted " + removed + " feedback record(s).");
} else {
  console.log("Commands: list | export --to PATH | delete --id FB-... | purge-before --date ISO");
  process.exitCode = command ? 1 : 0;
}
