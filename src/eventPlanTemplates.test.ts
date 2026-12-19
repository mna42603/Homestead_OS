// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { getTaskByDedupKey, listTasks, updateTask } from "./taskRepository";
import { applyEventPlanTemplateChange, createEventPlan, createEventPlanFromTemplate, createEventPlanTemplate, getEventPlan, getEventPlanTemplate, nextEventPlanOccurrenceDate, retireEventPlanTemplate, useEventPlanAgain } from "./eventPlans";

const planInput = () => ({
  id: "event-plan:seed",
  title: "Harvest supper",
  attendeeSummary: "Family harvest meal.",
  internalNotes: "Reserve the north table.",
  startDate: "2027-10-31",
  startTime: "17:00",
  allDay: false,
  location: "Barn",
  visibility: "household" as const,
  participantIds: [],
  stages: [{ id: "stage:setup", title: "Set the tables", instructions: "Use the clean linens.", kind: "before" as const, offsetMinutes: -1440, time: "", assigneeIds: [], categoryId: "general", priority: "normal" as const, visibility: "household" as const, estimatedMinutes: 30, checklist: [], enabled: true }],
});

describe("reusable Event Plan templates", () => {
  beforeEach(() => { localStorage.clear(); sessionStorage.clear(); });

  it("calculates calendar-safe selected recurrence intervals", () => {
    expect(nextEventPlanOccurrenceDate("2027-01-31", "monthly")).toBe("2027-02-28");
    expect(nextEventPlanOccurrenceDate("2028-01-31", "monthly")).toBe("2028-02-29");
    expect(nextEventPlanOccurrenceDate("2027-11-30", "quarterly")).toBe("2028-02-29");
    expect(nextEventPlanOccurrenceDate("2027-08-04", "semiannual")).toBe("2028-02-04");
    expect(nextEventPlanOccurrenceDate("2027-08-04", "annual")).toBe("2028-08-04");
    expect(nextEventPlanOccurrenceDate("2027-08-04", "custom", 5)).toBe("2028-01-04");
    expect(() => nextEventPlanOccurrenceDate("2027-08-04", "none")).toThrow("non-recurring");
  });

  it("creates each template occurrence and its preparation work exactly once across retries", () => {
    const seed = createEventPlan(planInput());
    const template = createEventPlanTemplate(seed.id, { id: "template:harvest", recurrence: "annual" });
    const first = createEventPlanFromTemplate(template.id, "2028-10-31");
    const retry = createEventPlanFromTemplate(template.id, "2028-10-31");
    expect(retry.id).toBe(first.id);
    expect(first).toMatchObject({ templateId: template.id, templateVersion: 1, occurrenceKey: "template:harvest:2028-10-31" });
    expect(listTasks({ source: "events" })).toHaveLength(2);
    expect(getEventPlan(first.id)?.eventId).toBeTruthy();
  });

  it("keeps completed work and unselected occurrences frozen while a confirmed template change affects selected future work", () => {
    const seed = createEventPlan(planInput());
    const template = createEventPlanTemplate(seed.id, { id: "template:harvest", recurrence: "annual" });
    const selected = createEventPlanFromTemplate(template.id, "2028-10-31");
    const untouched = createEventPlanFromTemplate(template.id, "2029-10-31");
    const completed = getTaskByDedupKey(`events:${selected.id}:stage:setup:event:actionable`)!;
    updateTask(completed.id, { done: true, status: "completed" });
    const result = applyEventPlanTemplateChange(template.id, { title: "Harvest supper and barn dance", stages: [{ ...planInput().stages[0], title: "Set tables and lanterns" }] }, [selected.id]);
    expect(result.template.version).toBe(2);
    expect(getEventPlan(selected.id)).toMatchObject({ title: "Harvest supper and barn dance", templateVersion: 2 });
    expect(getTaskByDedupKey(`events:${selected.id}:stage:setup:event:actionable`)?.title).toBe("Set the tables");
    expect(getEventPlan(untouched.id)).toMatchObject({ title: "Harvest supper", templateVersion: 1 });
    const later = createEventPlanFromTemplate(template.id, "2030-10-31");
    expect(later).toMatchObject({ title: "Harvest supper and barn dance", templateVersion: 2 });
    expect(getEventPlanTemplate(template.id)?.version).toBe(2);
  });

  it("supports one-time reuse and retirement without deleting completed history", () => {
    const seed = createEventPlan(planInput());
    const again = useEventPlanAgain(seed.id, "2028-10-31");
    expect(again.occurrenceKey).toContain("2028-10-31");
    const template = getEventPlanTemplate(again.templateId!)!;
    retireEventPlanTemplate(template.id);
    expect(() => createEventPlanFromTemplate(template.id, "2029-10-31")).toThrow("Retired");
    expect(getEventPlan(seed.id)).toBeTruthy();
    expect(getEventPlan(again.id)).toBeTruthy();
  });
});