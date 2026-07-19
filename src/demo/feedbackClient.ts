import { appRuntime } from "./appMode";
import { getDemoRuntimeContext } from "./demoRuntimeContext";
import type { DemoStorageRuntime } from "./demoStorage";
import type { FeedbackTargetCandidate, FeedbackTargetSelection } from "./feedbackTargets";

export const DEMO_FEEDBACK_ENDPOINT = "/__demo/feedback";
export const FEEDBACK_FORM_VERSION = "2026.07.19.1";
export const MAX_SCREENSHOT_BYTES = 1_000_000;

export type FeedbackCategory =
  | "not-working"
  | "confusing"
  | "missing"
  | "suggestion"
  | "accessibility"
  | "other";

export type FeedbackSeverity = "minor" | "moderate" | "major" | "blocked";

export type FeedbackReportInput = {
  goal: string;
  expected: string;
  actual: string;
  comment: string;
  category: FeedbackCategory;
  severity: FeedbackSeverity;
  replyName: string;
  replyAddress: string;
};

export type FeedbackScreenshot = {
  mimeType: "image/png" | "image/jpeg" | "image/webp";
  dataUrl: string;
  width: number;
  height: number;
  byteCount: number;
  originalName: string;
};

export type FeedbackPayload = {
  kind: "homestead-demo-feedback";
  version: 1;
  formVersion: string;
  target: FeedbackTargetSelection;
  report: FeedbackReportInput;
  runtime: Awaited<ReturnType<typeof getDemoRuntimeContext>>;
  evidence: { screenshot: FeedbackScreenshot | null };
};

export const blankFeedbackReport = (): FeedbackReportInput => ({
  goal: "",
  expected: "",
  actual: "",
  comment: "",
  category: "not-working",
  severity: "moderate",
  replyName: "",
  replyAddress: "",
});

const clean = (value: string, limit: number) =>
  value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim().slice(0, limit);

export async function buildFeedbackPayload(
  storage: DemoStorageRuntime,
  candidate: FeedbackTargetCandidate,
  report: FeedbackReportInput,
  screenshot: FeedbackScreenshot | null,
): Promise<FeedbackPayload> {
  const { element, key: _key, ...target } = candidate;
  return {
    kind: "homestead-demo-feedback",
    version: 1,
    formVersion: FEEDBACK_FORM_VERSION,
    target,
    report: {
      goal: clean(report.goal, 1_000),
      expected: clean(report.expected, 1_000),
      actual: clean(report.actual, 1_000),
      comment: clean(report.comment, 2_000),
      category: report.category,
      severity: report.severity,
      replyName: clean(report.replyName, 120),
      replyAddress: clean(report.replyAddress, 254),
    },
    runtime: await getDemoRuntimeContext(storage, { target: element }, window),
    evidence: { screenshot },
  };
}

export type FeedbackSubmitResult =
  | { ok: true; feedbackId: string; receivedAt: string }
  | { ok: false; reason: string; localFallback: true };

export async function submitDemoFeedback(
  payload: FeedbackPayload,
  fetcher: typeof fetch = fetch,
  hosted = appRuntime.isHostedDemo,
): Promise<FeedbackSubmitResult> {
  if (!hosted) {
    return { ok: false, reason: "Hosted feedback intake is unavailable in the local preview.", localFallback: true };
  }
  try {
    const response = await fetcher(DEMO_FEEDBACK_ENDPOINT, {
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify(payload),
    });
    if (!response.ok) {
      const reason = response.status === 429
        ? "Feedback is temporarily rate limited. Download the report and try again later."
        : "The private feedback inbox did not accept this report.";
      return { ok: false, reason, localFallback: true };
    }
    const value = await response.json() as Record<string, unknown>;
    if (typeof value.feedbackId !== "string" || typeof value.receivedAt !== "string") {
      return { ok: false, reason: "The feedback inbox returned an invalid receipt.", localFallback: true };
    }
    return { ok: true, feedbackId: value.feedbackId, receivedAt: value.receivedAt };
  } catch {
    return { ok: false, reason: "The feedback inbox is unavailable. Nothing was uploaded.", localFallback: true };
  }
}

export function downloadFeedbackPayload(payload: FeedbackPayload) {
  const content = JSON.stringify(payload, null, 2);
  const blob = new Blob([content], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "homestead-feedback-" + new Date().toISOString().replace(/[:.]/g, "-") + ".json";
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

function blobToDataUrl(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read the selected image."));
    reader.onload = () => resolve(String(reader.result));
    reader.readAsDataURL(blob);
  });
}

export async function prepareFeedbackScreenshot(file: File): Promise<FeedbackScreenshot> {
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
    throw new Error("Choose a PNG, JPEG, or WebP image.");
  }
  if (file.size > 8_000_000) throw new Error("Choose an image smaller than 8 MB.");
  if (typeof createImageBitmap !== "function") {
    throw new Error("This browser cannot safely remove image metadata. Submit without a screenshot.");
  }
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1_600 / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) {
    bitmap.close();
    throw new Error("This browser could not prepare the selected image.");
  }
  context.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const outputType = file.type === "image/png" ? "image/png" : "image/jpeg";
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, outputType, 0.78));
  if (!blob || blob.size > MAX_SCREENSHOT_BYTES) {
    throw new Error("The prepared screenshot is larger than 1 MB. Crop it and try again.");
  }
  return {
    mimeType: outputType,
    dataUrl: await blobToDataUrl(blob),
    width,
    height,
    byteCount: blob.size,
    originalName: clean(file.name, 120),
  };
}
