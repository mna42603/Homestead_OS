// @ts-nocheck

import { afterEach, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

let directory = "";
afterEach(async () => {
  if (directory) await rm(directory, { recursive: true, force: true });
  directory = "";
});

async function record(root, id, receivedAt) {
  const month = receivedAt.slice(0, 7);
  const folder = join(root, month);
  await mkdir(folder, { recursive: true });
  await writeFile(join(folder, id + ".json"), JSON.stringify({
    recordVersion: 1,
    feedbackId: id,
    receivedAt,
    testerAlias: "TESTER-01",
    status: "new",
    payload: {
      target: { pageId: "page.tasks", id: "tasks.record-row" },
      report: { category: "not-working", severity: "major" },
    },
  }));
}

function run(args, root) {
  return execFileSync(process.execPath, ["demo-host/feedback-admin.mjs", ...args], {
    cwd: process.cwd(),
    env: { ...process.env, DEMO_FEEDBACK_PATH: root },
    encoding: "utf8",
  });
}

describe("feedback owner retention operations", () => {
  it("lists, exports, deletes one record, and purges only records before a cutoff", async () => {
    directory = await mkdtemp(join(tmpdir(), "homestead-feedback-admin-"));
    const root = join(directory, "feedback");
    const oldId = "FB-20260701-AAAAAAAAAA";
    const middleId = "FB-20260715-BBBBBBBBBB";
    const newId = "FB-20260801-CCCCCCCCCC";
    await record(root, oldId, "2026-07-01T12:00:00.000Z");
    await record(root, middleId, "2026-07-15T12:00:00.000Z");
    await record(root, newId, "2026-08-01T12:00:00.000Z");

    const listed = run(["list"], root);
    expect(listed).toContain(oldId);
    expect(listed).toContain(newId);

    const exported = join(directory, "owner-export");
    expect(run(["export", "--to", exported], root)).toContain("Exported feedback inbox");
    expect(await readFile(join(exported, "2026-07", oldId + ".json"), "utf8")).toContain(oldId);

    expect(run(["delete", "--id", middleId], root)).toContain("Deleted " + middleId);
    await expect(readFile(join(root, "2026-07", middleId + ".json"), "utf8")).rejects.toMatchObject({ code: "ENOENT" });

    expect(run(["purge-before", "--date", "2026-07-15T00:00:00.000Z"], root)).toContain("Deleted 1 feedback record");
    await expect(readFile(join(root, "2026-07", oldId + ".json"), "utf8")).rejects.toMatchObject({ code: "ENOENT" });
    expect(await readFile(join(root, "2026-08", newId + ".json"), "utf8")).toContain(newId);
  });
});
