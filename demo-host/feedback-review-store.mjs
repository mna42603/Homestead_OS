import { createHash } from "node:crypto";
import { appendFile, mkdir, readFile, readdir, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

export const REVIEW_STATUSES = ["new", "reviewed", "rejected", "duplicate", "deferred", "published"];
const clean = (value, limit = 4000) => String(value ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, limit);
const safeId = (value) => /^[A-Z0-9._-]{3,120}$/i.test(String(value ?? "")) ? String(value) : null;

export function sanitizeGithubMarkdown(value, limit = 8000) {
  return clean(value, limit)
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<\/?(?:script|style|iframe|object|embed|form)[^>]*>/gi, "")
    .replace(/\b(authorization|cookie|set-cookie|x-api-key)\s*:\s*\S+/gi, "$1: [redacted]")
    .replace(/\b(?:gh[pousr]_|github_pat_)[A-Za-z0-9_]{20,}\b/g, "[redacted-token]");
}

export function feedbackFingerprint(record) {
  const p = record.payload ?? {}, r = p.report ?? {}, t = p.target ?? {};
  return createHash("sha256").update(JSON.stringify(
    [t.pageId, t.id, r.category, r.goal, r.expected, r.actual].map((v) => clean(v, 1000).toLowerCase()),
  )).digest("hex");
}

export function reviewOf(record) {
  const old = record.review && typeof record.review === "object" ? record.review : {};
  return {
    revision: Number.isSafeInteger(old.revision) ? old.revision : 0,
    status: REVIEW_STATUSES.includes(old.status) ? old.status : (REVIEW_STATUSES.includes(record.status) ? record.status : "new"),
    ownerSummary: clean(old.ownerSummary, 2000), ownerNotes: clean(old.ownerNotes, 4000),
    redactions: Array.isArray(old.redactions) ? old.redactions.map((v) => clean(v, 200)).filter(Boolean).slice(0, 30) : [],
    sourceFeedbackIds: Array.from(new Set([record.feedbackId, ...(old.sourceFeedbackIds ?? [])].filter(safeId))),
    duplicateOf: safeId(old.duplicateOf),
    githubIssue: old.githubIssue && typeof old.githubIssue === "object" ? {
      number: Number(old.githubIssue.number) || null,
      url: /^https:\/\/github\.com\//.test(String(old.githubIssue.url ?? "")) ? String(old.githubIssue.url) : null,
      publishedAt: clean(old.githubIssue.publishedAt, 40),
    } : null,
    updatedAt: clean(old.updatedAt, 40), updatedBy: safeId(old.updatedBy),
  };
}

async function recordPaths(root) {
  const result = [];
  try {
    for (const month of await readdir(root, { withFileTypes: true })) {
      if (!month.isDirectory() || !/^\d{4}-\d{2}$/.test(month.name)) continue;
      for (const file of await readdir(join(root, month.name), { withFileTypes: true })) {
        if (file.isFile() && /^FB-[A-Z0-9-]+\.json$/i.test(file.name)) result.push(join(root, month.name, file.name));
      }
    }
  } catch (error) { if (error?.code !== "ENOENT") throw error; }
  return result.sort().reverse();
}

export async function listFeedbackForReview(root, filters = {}) {
  const records = [];
  for (const path of await recordPaths(root)) {
    try {
      const source = JSON.parse(await readFile(path, "utf8")), review = reviewOf(source);
      const record = { ...source, review };
      const haystack = JSON.stringify([record.feedbackId, record.payload?.target?.label, record.payload?.target?.pageTitle, record.payload?.report?.goal, review.ownerSummary]).toLowerCase();
      if (filters.status && review.status !== filters.status) continue;
      if (filters.category && record.payload?.report?.category !== filters.category) continue;
      if (filters.severity && record.payload?.report?.severity !== filters.severity) continue;
      if (filters.query && !haystack.includes(String(filters.query).toLowerCase())) continue;
      records.push({ path, record });
    } catch { /* Preserve malformed or future-version records; never silently delete them. */ }
  }
  return records;
}

export async function findFeedbackForReview(root, id) {
  if (!safeId(id)) return null;
  return (await listFeedbackForReview(root)).find(({ record }) => record.feedbackId === id) ?? null;
}

async function atomicWrite(path, record) {
  const temporary = path + "." + process.pid + ".review.tmp";
  await writeFile(temporary, JSON.stringify(record, null, 2), { encoding: "utf8", mode: 0o600 });
  await rename(temporary, path);
}

export async function appendOwnerAudit(path, event, clock = () => new Date()) {
  if (!path) return;
  const actorId = safeId(event.actorId);
  if (!actorId) throw new Error("A privacy-safe owner actor ID is required.");
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  await appendFile(path, JSON.stringify({
    at: clock().toISOString(), actorId, action: clean(event.action, 80), result: clean(event.result, 80),
    feedbackId: safeId(event.feedbackId), sourceFeedbackIds: (event.sourceFeedbackIds ?? []).filter(safeId),
    githubIssueNumber: Number(event.githubIssueNumber) || null,
  }) + "\n", { encoding: "utf8", mode: 0o600 });
}

export async function updateFeedbackReview(root, id, mutation, actorId, expectedRevision, clock = () => new Date()) {
  const found = await findFeedbackForReview(root, id);
  if (!found) throw Object.assign(new Error("Feedback was not found."), { code: "NOT_FOUND" });
  const current = reviewOf(found.record);
  if (Number(expectedRevision) !== current.revision) throw Object.assign(new Error("Feedback changed; reload before saving."), { code: "REVISION_CONFLICT" });
  const status = mutation.status ?? current.status;
  if (!REVIEW_STATUSES.includes(status)) throw new Error("Invalid review status.");
  const review = {
    ...current, revision: current.revision + 1, status,
    ownerSummary: mutation.ownerSummary === undefined ? current.ownerSummary : clean(mutation.ownerSummary, 2000),
    ownerNotes: mutation.ownerNotes === undefined ? current.ownerNotes : clean(mutation.ownerNotes, 4000),
    redactions: mutation.redactions === undefined ? current.redactions : String(mutation.redactions).split(/\r?\n/).map((v) => clean(v, 200)).filter(Boolean).slice(0, 30),
    updatedAt: clock().toISOString(), updatedBy: safeId(actorId),
  };
  const record = { ...found.record, status, review };
  await atomicWrite(found.path, record);
  return record;
}

export async function mergeFeedbackRecords(root, primaryId, duplicateIds, actorId, expectedRevision, clock = () => new Date()) {
  const primary = await findFeedbackForReview(root, primaryId);
  if (!primary) throw Object.assign(new Error("Primary feedback was not found."), { code: "NOT_FOUND" });
  const base = reviewOf(primary.record);
  if (Number(expectedRevision) !== base.revision) throw Object.assign(new Error("Feedback changed; reload before merging."), { code: "REVISION_CONFLICT" });
  const ids = Array.from(new Set((duplicateIds ?? []).filter((id) => safeId(id) && id !== primaryId)));
  const sources = new Set(base.sourceFeedbackIds);
  for (const id of ids) {
    const found = await findFeedbackForReview(root, id);
    if (!found) throw Object.assign(new Error("Duplicate feedback was not found."), { code: "NOT_FOUND" });
    const review = reviewOf(found.record);
    review.sourceFeedbackIds.forEach((source) => sources.add(source));
    await atomicWrite(found.path, { ...found.record, status: "duplicate", review: { ...review, revision: review.revision + 1, status: "duplicate", duplicateOf: primaryId, updatedAt: clock().toISOString(), updatedBy: safeId(actorId) } });
  }
  const record = { ...primary.record, status: "reviewed", review: { ...base, revision: base.revision + 1, status: "reviewed", sourceFeedbackIds: [...sources], updatedAt: clock().toISOString(), updatedBy: safeId(actorId) } };
  await atomicWrite(primary.path, record);
  return record;
}

export function createGithubIssueDraft(record) {
  const review = reviewOf(record), report = record.payload?.report ?? {}, target = record.payload?.target ?? {}, runtime = record.payload?.runtime ?? {};
  const summary = review.ownerSummary || report.actual || report.goal || "Demo feedback";
  const section = (title, value) => `## ${title}\n${sanitizeGithubMarkdown(value) || "Not provided."}`;
  const body = [
    section("Summary", summary), section("Tester goal", report.goal), section("Expected behavior", report.expected),
    section("Actual behavior", report.actual), section("Owner review notes", review.ownerNotes),
    section("Category and severity", `${report.category || "unknown"} / ${report.severity || "unknown"}`),
    section("Feedback target", `${target.label || "Unknown"} (${target.id || "unknown"}) on ${target.pageTitle || target.pageId || "unknown"}`),
    section("Reproduction context", `Route: ${target.route || runtime.route || "unknown"}\nBuild: ${runtime.buildVersion || record.deploymentBuildId || "unknown"}`),
    section("Environment", `${runtime.browser?.name || "Unknown browser"} ${runtime.browser?.version || ""}; ${runtime.operatingSystem?.family || "Unknown OS"}; ${runtime.device?.class || "unknown device"}`),
    section("Source feedback", review.sourceFeedbackIds.map((id) => `- ${id}`).join("\n")),
    section("Privacy and evidence", `Contact details are excluded. Screenshots remain in the private review store and are not attached automatically.${review.redactions.length ? `\nApplied redactions: ${review.redactions.join("; ")}` : ""}`),
    `<!-- homestead-demo-feedback:${record.feedbackId} -->`,
  ].join("\n\n");
  return { title: `[Demo feedback] ${sanitizeGithubMarkdown(summary, 140)}`, body, labels: ["demo-feedback"] };
}

export async function markFeedbackPublished(root, id, publication, actorId, expectedRevision, clock = () => new Date()) {
  const record = await updateFeedbackReview(root, id, { status: "published" }, actorId, expectedRevision, clock);
  record.review.githubIssue = { number: Number(publication.number), url: String(publication.url), publishedAt: clock().toISOString() };
  const found = await findFeedbackForReview(root, id);
  await atomicWrite(found.path, record);
  return record;
}
