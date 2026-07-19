import { randomBytes } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

export const FEEDBACK_RECORD_VERSION = 1;
export const MAX_FEEDBACK_BODY_BYTES = 1_500_000;
export const MAX_FEEDBACK_SCREENSHOT_BYTES = 1_000_000;
const stablePattern = /^[a-z0-9][a-z0-9._-]{0,119}$/i;
const categories = ["not-working","confusing","missing","suggestion","accessibility","other"];
const severities = ["minor","moderate","major","blocked"];
const targetTypes = ["page","section","tab","record","field","action","modal","status","message"];

export class FeedbackValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = "FeedbackValidationError";
  }
}

const object = (value, label) => {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new FeedbackValidationError(label + " must be an object.");
  return value;
};
const clean = (value, limit, label, required = false) => {
  if (typeof value !== "string") {
    if (!required && (value === null || value === undefined)) return "";
    throw new FeedbackValidationError(label + " must be text.");
  }
  const result = value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim().slice(0, limit);
  if (required && !result) throw new FeedbackValidationError(label + " is required.");
  return result;
};
const stable = (value, label, required = false) => {
  const result = clean(value, 120, label, required);
  if (result && !stablePattern.test(result)) throw new FeedbackValidationError(label + " is invalid.");
  return result || null;
};
const number = (value, minimum, maximum) => {
  if (value === null || value === undefined || value === "") return null;
  const result = Number(value);
  return Number.isFinite(result) ? Math.min(maximum, Math.max(minimum, result)) : null;
};
const boolean = (value) => value === true;
const date = (value) => typeof value === "string" && !Number.isNaN(Date.parse(value)) ? value : null;
const oneOf = (value, values, label) => {
  if (!values.includes(value)) throw new FeedbackValidationError(label + " is invalid.");
  return value;
};

function sanitizeTarget(value) {
  const target = object(value, "target");
  return {
    id: stable(target.id, "target.id", true),
    pageId: stable(target.pageId, "target.pageId", true),
    pageTitle: clean(target.pageTitle, 120, "target.pageTitle", true),
    route: clean(target.route, 160, "target.route", true),
    moduleId: stable(target.moduleId, "target.moduleId", true),
    capabilityId: stable(target.capabilityId, "target.capabilityId", true),
    type: oneOf(target.type, targetTypes, "target.type"),
    label: clean(target.label, 120, "target.label", true),
    entityType: stable(target.entityType, "target.entityType"),
    demoRecordId: stable(target.demoRecordId, "target.demoRecordId"),
    activeTab: stable(target.activeTab, "target.activeTab"),
    subview: stable(target.subview, "target.subview"),
    modal: stable(target.modal, "target.modal"),
    workflowStep: stable(target.workflowStep, "target.workflowStep"),
    parentTargetIds: Array.isArray(target.parentTargetIds)
      ? target.parentTargetIds.slice(0, 8).map((item) => stable(item, "target.parentTargetIds")).filter(Boolean)
      : [],
  };
}

function sanitizeRuntime(value) {
  const runtime = object(value, "runtime");
  const browser = object(runtime.browser, "runtime.browser");
  const os = object(runtime.operatingSystem, "runtime.operatingSystem");
  const device = object(runtime.device, "runtime.device");
  const preferences = object(runtime.preferences, "runtime.preferences");
  const storage = object(runtime.storage, "runtime.storage");
  return {
    applicationVersion: clean(runtime.applicationVersion, 64, "runtime.applicationVersion", true),
    buildVersion: clean(runtime.buildVersion, 64, "runtime.buildVersion", true),
    buildId: clean(runtime.buildId, 80, "runtime.buildId", true),
    demoSchemaVersion: number(runtime.demoSchemaVersion, 0, 1_000),
    demoSeedVersion: clean(runtime.demoSeedVersion, 64, "runtime.demoSeedVersion", true),
    disclosureVersion: clean(runtime.disclosureVersion, 64, "runtime.disclosureVersion", true),
    route: clean(runtime.route, 160, "runtime.route", true),
    pageId: stable(runtime.pageId, "runtime.pageId", true),
    moduleId: stable(runtime.moduleId, "runtime.moduleId", true),
    capabilityId: stable(runtime.capabilityId, "runtime.capabilityId", true),
    selectedFeedbackTargetId: stable(runtime.selectedFeedbackTargetId, "runtime.selectedFeedbackTargetId", true),
    selectedEntityType: stable(runtime.selectedEntityType, "runtime.selectedEntityType"),
    selectedDemoRecordId: stable(runtime.selectedDemoRecordId, "runtime.selectedDemoRecordId"),
    activeTab: stable(runtime.activeTab, "runtime.activeTab"),
    subview: stable(runtime.subview, "runtime.subview"),
    modal: stable(runtime.modal, "runtime.modal"),
    workflowStep: stable(runtime.workflowStep, "runtime.workflowStep"),
    enabledDemoCapabilityFlags: Array.isArray(runtime.enabledDemoCapabilityFlags)
      ? runtime.enabledDemoCapabilityFlags.slice(0, 100).map((item) => stable(item, "runtime.capability")).filter(Boolean)
      : [],
    browser: { name:clean(browser.name,40,"runtime.browser.name",true), version:clean(browser.version,40,"runtime.browser.version",true) },
    operatingSystem: { family:clean(os.family,40,"runtime.operatingSystem.family",true), version:clean(os.version,40,"runtime.operatingSystem.version",true) },
    device: {
      class: oneOf(device.class, ["mobile","tablet","desktop"], "runtime.device.class"),
      touch: boolean(device.touch),
      viewportWidth: number(device.viewportWidth, 1, 20_000),
      viewportHeight: number(device.viewportHeight, 1, 20_000),
      devicePixelRatio: number(device.devicePixelRatio, 0.1, 20),
    },
    locale: clean(runtime.locale, 40, "runtime.locale", true),
    timeZone: clean(runtime.timeZone, 80, "runtime.timeZone", true),
    preferences: {
      colorScheme: oneOf(preferences.colorScheme, ["light","dark"], "runtime.preferences.colorScheme"),
      reducedMotion: boolean(preferences.reducedMotion),
      increasedContrast: boolean(preferences.increasedContrast),
    },
    online: boolean(runtime.online),
    displayMode: oneOf(runtime.displayMode, ["browser","installed-pwa"], "runtime.displayMode"),
    storage: {
      available: boolean(storage.available),
      state: oneOf(storage.state, ["ready","incompatible"], "runtime.storage.state"),
      approximateUsageBytes: number(storage.approximateUsageBytes, 0, Number.MAX_SAFE_INTEGER),
      approximateQuotaBytes: number(storage.approximateQuotaBytes, 0, Number.MAX_SAFE_INTEGER),
    },
    lastSuccessfulDemoExportAt: date(runtime.lastSuccessfulDemoExportAt),
    timestamp: date(runtime.timestamp),
  };
}

function sanitizeScreenshot(value) {
  if (value === null || value === undefined) return null;
  const screenshot = object(value, "screenshot");
  const mimeType = oneOf(screenshot.mimeType, ["image/png","image/jpeg","image/webp"], "screenshot.mimeType");
  const prefix = "data:" + mimeType + ";base64,";
  if (typeof screenshot.dataUrl !== "string" || !screenshot.dataUrl.startsWith(prefix)) throw new FeedbackValidationError("Screenshot data is invalid.");
  const estimatedBytes = Math.floor((screenshot.dataUrl.length - prefix.length) * 0.75);
  if (estimatedBytes > MAX_FEEDBACK_SCREENSHOT_BYTES) throw new FeedbackValidationError("Screenshot exceeds 1 MB.");
  return {
    mimeType,
    dataUrl: screenshot.dataUrl,
    width: number(screenshot.width, 1, 10_000),
    height: number(screenshot.height, 1, 10_000),
    byteCount: estimatedBytes,
    originalName: clean(screenshot.originalName, 120, "screenshot.originalName"),
  };
}

export function sanitizeFeedbackPayload(value) {
  const payload = object(value, "feedback");
  if (payload.kind !== "homestead-demo-feedback" || payload.version !== 1) throw new FeedbackValidationError("Unsupported feedback payload.");
  const report = object(payload.report, "report");
  const evidence = object(payload.evidence, "evidence");
  return {
    kind: "homestead-demo-feedback",
    version: 1,
    formVersion: clean(payload.formVersion, 64, "formVersion", true),
    target: sanitizeTarget(payload.target),
    report: {
      goal: clean(report.goal, 1_000, "report.goal", true),
      expected: clean(report.expected, 1_000, "report.expected", true),
      actual: clean(report.actual, 1_000, "report.actual", true),
      comment: clean(report.comment, 2_000, "report.comment"),
      category: oneOf(report.category, categories, "report.category"),
      severity: oneOf(report.severity, severities, "report.severity"),
      replyName: clean(report.replyName, 120, "report.replyName"),
      replyAddress: clean(report.replyAddress, 254, "report.replyAddress"),
    },
    runtime: sanitizeRuntime(payload.runtime),
    evidence: { screenshot:sanitizeScreenshot(evidence.screenshot) },
  };
}

export function createFeedbackId(clock = () => new Date()) {
  return "FB-" + clock().toISOString().slice(0,10).replaceAll("-","") + "-" + randomBytes(5).toString("hex").toUpperCase();
}

export async function writeFeedbackRecord(root, payload, session, metadata = {}, clock = () => new Date()) {
  const receivedAt = clock().toISOString();
  const feedbackId = createFeedbackId(clock);
  const safePayload = sanitizeFeedbackPayload(payload);
  const record = {
    recordVersion: FEEDBACK_RECORD_VERSION,
    feedbackId,
    receivedAt,
    testerAccessId: stable(session.testerAccessId, "testerAccessId", true),
    testerAlias: stable(session.alias, "testerAlias", true),
    accessRoundId: stable(session.accessRoundId, "accessRoundId"),
    deploymentBuildId: clean(metadata.deploymentBuildId, 80, "deploymentBuildId"),
    status: "new",
    payload: safePayload,
  };
  const month = receivedAt.slice(0,7);
  const path = join(root, month, feedbackId + ".json");
  await mkdir(dirname(path), { recursive:true, mode:0o700 });
  const temporary = path + "." + process.pid + ".tmp";
  await writeFile(temporary, JSON.stringify(record, null, 2), { encoding:"utf8", mode:0o600 });
  await rename(temporary, path);
  return { feedbackId, receivedAt, path, record };
}

export async function readFeedbackRecord(path) {
  return JSON.parse(await readFile(path, "utf8"));
}
