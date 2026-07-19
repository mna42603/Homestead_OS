// @ts-nocheck

import { afterEach, describe, expect, it } from "vitest";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  FeedbackValidationError,
  sanitizeFeedbackPayload,
  writeFeedbackRecord,
} from "./feedback-store.mjs";

let directory = "";
afterEach(async () => {
  if (directory) await rm(directory, { recursive: true, force: true });
  directory = "";
});

function fixture() {
  return {
    kind: "homestead-demo-feedback",
    version: 1,
    formVersion: "2026.07.19.1",
    target: {
      id: "tasks.record-row",
      pageId: "page.tasks",
      pageTitle: "Tasks",
      route: "#tasks",
      moduleId: "module.tasks",
      capabilityId: "capability.task-lifecycle",
      type: "record",
      label: "Feed north coop",
      entityType: "task",
      demoRecordId: "demo-seed-task-feed",
      activeTab: null,
      subview: null,
      modal: null,
      workflowStep: null,
      parentTargetIds: ["page.tasks.root"],
    },
    report: {
      goal: "Complete the chore",
      expected: "The task moves to completed",
      actual: "The button did not respond",
      comment: "Please make the state clearer.",
      category: "not-working",
      severity: "major",
      replyName: "Tester",
      replyAddress: "tester@example.com",
    },
    runtime: {
      applicationVersion: "0.1.0",
      buildVersion: "phase-3.0.0",
      buildId: "build-111",
      demoSchemaVersion: 1,
      demoSeedVersion: "2026.07.18.1",
      disclosureVersion: "2026.07.19.2",
      route: "#tasks",
      pageId: "page.tasks",
      moduleId: "module.tasks",
      capabilityId: "capability.task-lifecycle",
      selectedFeedbackTargetId: "tasks.record-row",
      selectedEntityType: "task",
      selectedDemoRecordId: "demo-seed-task-feed",
      activeTab: null,
      subview: null,
      modal: null,
      workflowStep: null,
      enabledDemoCapabilityFlags: ["capability.task-lifecycle"],
      browser: { name: "Chrome", version: "126" },
      operatingSystem: { family: "Windows", version: "10" },
      device: {
        class: "desktop",
        touch: false,
        viewportWidth: 1440,
        viewportHeight: 900,
        devicePixelRatio: 1,
      },
      locale: "en-US",
      timeZone: "America/Chicago",
      preferences: {
        colorScheme: "light",
        reducedMotion: false,
        increasedContrast: false,
      },
      online: true,
      displayMode: "browser",
      storage: {
        available: true,
        state: "ready",
        approximateUsageBytes: null,
        approximateQuotaBytes: null,
      },
      lastSuccessfulDemoExportAt: null,
      timestamp: "2026-07-19T12:00:00.000Z",
    },
    evidence: { screenshot: null },
  };
}

describe("isolated demo feedback repository", () => {
  it("allowlists, versions, and atomically stores a private feedback record", async () => {
    directory = await mkdtemp(join(tmpdir(), "homestead-feedback-"));
    const input = fixture();
    input.cookie = "secret-cookie";
    input.localStorage = { production: "do-not-store" };
    input.runtime.authorization = "Bearer secret";
    input.report.hidden = "not-allowlisted";
    const saved = await writeFeedbackRecord(
      directory,
      input,
      { testerAccessId: "tester-01", alias: "TESTER-01", accessRoundId: "round-01" },
      { deploymentBuildId: "nas-build-111" },
      () => new Date("2026-07-19T12:00:00.000Z"),
    );
    expect(saved.feedbackId).toMatch(/^FB-20260719-[A-F0-9]{10}$/);
    expect(saved.path).toContain(join("2026-07", saved.feedbackId + ".json"));
    const raw = await readFile(saved.path, "utf8");
    const stored = JSON.parse(raw);
    expect(stored).toMatchObject({
      recordVersion: 1,
      testerAccessId: "tester-01",
      testerAlias: "TESTER-01",
      deploymentBuildId: "nas-build-111",
      status: "new",
    });
    expect(stored.payload.report.replyAddress).toBe("tester@example.com");
    expect(raw).not.toMatch(/secret-cookie|do-not-store|Bearer secret|not-allowlisted/);
  });

  it("rejects missing required fields and oversized screenshots", () => {
    const missing = fixture();
    missing.report.goal = "";
    expect(() => sanitizeFeedbackPayload(missing)).toThrow(FeedbackValidationError);
    const oversized = fixture();
    oversized.evidence.screenshot = {
      mimeType: "image/png",
      dataUrl: "data:image/png;base64," + "A".repeat(1_400_000),
      width: 1000,
      height: 800,
      originalName: "screen.png",
    };
    expect(() => sanitizeFeedbackPayload(oversized)).toThrow(/1 MB/);
  });

  it("preserves null storage estimates instead of inventing zero values", () => {
    const sanitized = sanitizeFeedbackPayload(fixture());
    expect(sanitized.runtime.storage.approximateUsageBytes).toBeNull();
    expect(sanitized.runtime.storage.approximateQuotaBytes).toBeNull();
  });
});
