// @vitest-environment jsdom

import { afterEach, describe, expect, it } from "vitest";
import {
  closestFeedbackTarget,
  feedbackTargetFromElement,
  isDeclaredFeedbackTarget,
  listFeedbackTargets,
} from "./feedbackTargets";

afterEach(() => {
  document.body.innerHTML = "";
  window.location.hash = "";
});

describe("stable demo feedback targets", () => {
  it("accepts only registry-backed targets and captures privacy-safe context", () => {
    window.location.hash = "tasks";
    const page = document.createElement("main");
    page.dataset.feedbackId = "page.tasks.root";
    page.dataset.feedbackType = "page";
    page.dataset.feedbackLabel = "Tasks";
    const record = document.createElement("button");
    record.dataset.feedbackId = "tasks.record-row";
    record.dataset.feedbackLabel = "Feed north coop";
    record.dataset.entityType = "task";
    record.dataset.demoRecordId = "demo-seed-task-feed";
    page.append(record);
    document.body.append(page);

    expect(isDeclaredFeedbackTarget("tasks.record-row")).toBe(true);
    expect(isDeclaredFeedbackTarget("tasks.secret-record")).toBe(false);
    expect(feedbackTargetFromElement(record)).toMatchObject({
      id: "tasks.record-row",
      pageId: "page.tasks",
      pageTitle: "Tasks",
      route: "#tasks",
      type: "record",
      label: "Feed north coop",
      entityType: "task",
      demoRecordId: "demo-seed-task-feed",
      parentTargetIds: ["page.tasks.root"],
    });
    expect(listFeedbackTargets()).toHaveLength(2);
    expect(closestFeedbackTarget(record.querySelector("span") ?? record)?.id).toBe("tasks.record-row");
  });

  it("ignores undeclared DOM annotations and unstable record identifiers", () => {
    window.location.hash = "tasks";
    const element = document.createElement("section");
    element.dataset.feedbackId = "tasks.secret-record";
    element.dataset.demoRecordId = "../../private";
    document.body.append(element);
    expect(feedbackTargetFromElement(element)).toBeNull();
    expect(listFeedbackTargets()).toEqual([]);
  });

  it("provides one page-root target on every registered route", async () => {
    const { demoCapabilityRegistry } = await import("./demoRegistry");
    for (const route of demoCapabilityRegistry.routes) {
      window.location.hash = route.route;
      const page = document.createElement("main");
      page.dataset.feedbackId = route.pageId + ".root";
      page.dataset.feedbackLabel = route.pageTitle;
      expect(feedbackTargetFromElement(page)?.pageId).toBe(route.pageId);
    }
  });
});
