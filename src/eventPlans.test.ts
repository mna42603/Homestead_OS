// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { getEvent } from "./eventRepository";
import { cancelEventPlan, createEventPlan, getEventPlan, previewEventPlanCancellation, previewEventPlanMove, updateEventPlan } from "./eventPlans";
import { getTaskByDedupKey, listTasks, updateTask } from "./taskRepository";

const planInput = () => ({
  id: "event-plan:fall-festival",
  title: "Fall festival",
  attendeeSummary: "A family gathering.",
  internalNotes: "Keep the equipment gate private.",
  startDate: "2026-10-10",
  startTime: "10:00",
  allDay: false,
  location: "North pasture",
  visibility: "household" as const,
  participantIds: [],
  stages: [
    { id: "stage:mow", title: "Mow arrival path", instructions: "Use the marked route.", kind: "before" as const, offsetMinutes: -10080, time: "", assigneeIds: [], categoryId: "maintenance", priority: "normal" as const, visibility: "household" as const, estimatedMinutes: 60, checklist: ["Check gate"], enabled: true },
    { id: "stage:cleanup", title: "Clean up signs", instructions: "Store signs in the shed.", kind: "after" as const, offsetMinutes: 1440, time: "", assigneeIds: [], categoryId: "general", priority: "normal" as const, visibility: "private" as const, estimatedMinutes: null, checklist: [], enabled: true },
  ],
});

describe("Event Plans", () => {
  beforeEach(() => { localStorage.clear(); sessionStorage.clear(); });

  it("creates exactly one Calendar event and one Task per preparation stage", () => {
    const created = createEventPlan(planInput());
    const repeated = createEventPlan(planInput());
    expect(repeated.id).toBe(created.id);
    expect(listTasks({ source: "events" })).toHaveLength(2);
    const event = getEvent(created.eventId);
    expect(event).toMatchObject({ title: "Fall festival", source: "events", sourceRecordId: created.id });
    expect(event?.linkedTaskIds).toHaveLength(2);
    expect(getEventPlan(created.id)?.internalNotes).toContain("private");
  });

  it("previews and moves incomplete preparation work without moving completed history", () => {
    const created = createEventPlan(planInput());
    expect(previewEventPlanMove(created.id, "2026-10-17").map(item => item.dueDate)).toEqual(["2026-10-10", "2026-10-18"]);
    const completed = getTaskByDedupKey("events:event-plan:fall-festival:stage:mow:event:actionable")!;
    updateTask(completed.id, { done: true, status: "completed" });
    updateEventPlan(created.id, { startDate: "2026-10-17" });
    expect(getTaskByDedupKey("events:event-plan:fall-festival:stage:mow:event:actionable")?.dueDate).toBe("2026-10-03");
    expect(getTaskByDedupKey("events:event-plan:fall-festival:stage:cleanup:event:actionable")?.dueDate).toBe("2026-10-18");
    expect(getEvent(getEventPlan(created.id)!.eventId)?.startDate).toBe("2026-10-17");
  });

  it("does not allow preparation work to become more visible than the event and archives only incomplete work on cancellation", () => {
    expect(() => createEventPlan({ ...planInput(), visibility: "private", stages: [{ ...planInput().stages[0], visibility: "household" }] })).toThrow("more visible");
    const created = createEventPlan(planInput());
    const consequences = previewEventPlanCancellation(created.id);
    expect(consequences).toHaveLength(2);
    const cancelled = cancelEventPlan(created.id);
    expect(cancelled.status).toBe("cancelled");
    expect(listTasks({ source: "events", archived: true })).toHaveLength(2);
    expect(getEvent(cancelled.eventId)?.archived).toBe(true);
  });
});