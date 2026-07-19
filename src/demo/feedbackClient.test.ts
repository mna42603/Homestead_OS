// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { installDemoStorage, type DemoStorageRuntime } from "./demoStorage";
import {
  blankFeedbackReport,
  buildFeedbackPayload,
  DEMO_FEEDBACK_ENDPOINT,
  submitDemoFeedback,
  type FeedbackPayload,
} from "./feedbackClient";
import { feedbackTargetFromElement } from "./feedbackTargets";

let storage: DemoStorageRuntime | null = null;
afterEach(() => {
  storage?.destroy();
  storage = null;
  localStorage.clear();
  vi.restoreAllMocks();
  window.location.hash = "";
});

async function payload() {
  window.location.hash = "tasks";
  storage = installDemoStorage(window);
  localStorage.setItem("production.secret", "must-not-leave-browser");
  const element = document.createElement("button");
  element.dataset.feedbackId = "tasks.record-row";
  element.dataset.feedbackLabel = "Feed north coop";
  element.dataset.entityType = "task";
  element.dataset.demoRecordId = "demo-seed-task-feed";
  const candidate = feedbackTargetFromElement(element)!;
  const report = {
    ...blankFeedbackReport(),
    goal: "Complete the chore",
    expected: "The task moves to completed",
    actual: "The button did not respond",
  };
  return buildFeedbackPayload(storage, candidate, report, null);
}

describe("privacy-safe feedback client", () => {
  it("builds an allowlisted payload without browser-local operational records", async () => {
    const value = await payload();
    expect(value.target).toMatchObject({
      id: "tasks.record-row",
      demoRecordId: "demo-seed-task-feed",
    });
    expect(value.runtime.selectedFeedbackTargetId).toBe("tasks.record-row");
    expect(JSON.stringify(value)).not.toContain("must-not-leave-browser");
    expect(JSON.stringify(value)).not.toMatch(/cookie|authorization|accessToken/i);
  });

  it("never calls the network from a local demo", async () => {
    const value = await payload();
    const fetcher = vi.fn();
    const result = await submitDemoFeedback(value, fetcher as typeof fetch, false);
    expect(result).toMatchObject({ ok: false, localFallback: true });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("posts only to the same-origin feedback endpoint in a hosted demo", async () => {
    const value = await payload();
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      feedbackId: "FB-20260719-ABC123",
      receivedAt: "2026-07-19T12:00:00.000Z",
    }), { status: 201, headers: { "content-type": "application/json" } }));
    const result = await submitDemoFeedback(value, fetcher as typeof fetch, true);
    expect(result).toMatchObject({ ok: true, feedbackId: "FB-20260719-ABC123" });
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher).toHaveBeenCalledWith(DEMO_FEEDBACK_ENDPOINT, expect.objectContaining({
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
    }));
  });

  it("falls back locally on a rejected or unavailable inbox", async () => {
    const value = await payload();
    const rejected = await submitDemoFeedback(
      value,
      vi.fn().mockResolvedValue(new Response("{}", { status: 429 })) as typeof fetch,
      true,
    );
    expect(rejected).toMatchObject({ ok: false, localFallback: true });
    const unavailable = await submitDemoFeedback(
      value,
      vi.fn().mockRejectedValue(new Error("offline")) as typeof fetch,
      true,
    );
    expect(unavailable).toMatchObject({ ok: false, localFallback: true });
  });
});
