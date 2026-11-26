// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { synchronizeSourceRoutine, type SourceRoutine } from "./sourceSynchronization";
import { getTask, updateTask } from "./taskRepository";
import { allEvents } from "./eventRepository";
import { getScheduleByTask, updateSchedule } from "./scheduling";

const routine: SourceRoutine = { source: "livestock", sourceRecordId: "demo-animal", sourceRoutineId: "care", outputType: "both", enabled: true, title: "Check water", dueDate: "2026-09-21", time: "09:00", defaultAssigneeIds: [], recurrence: "none" };
beforeEach(() => { localStorage.clear(); sessionStorage.clear(); vi.useFakeTimers(); vi.setSystemTime(new Date("2026-09-20T12:00:00Z")); });
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); localStorage.clear(); sessionStorage.clear(); });

it("leaves task, schedule and event revisions untouched when a source is reopened unchanged", () => {
  const result = synchronizeSourceRoutine(routine);
  expect(result.ok).toBe(true); if (!result.ok || !result.taskId) throw new Error("Missing task");
  const before = { task: getTask(result.taskId), schedule: getScheduleByTask(result.taskId), events: allEvents() };
  vi.advanceTimersByTime(60_000);
  const writes = vi.spyOn(Storage.prototype, "setItem");
  expect(synchronizeSourceRoutine(routine)).toEqual(result);
  expect({ task: getTask(result.taskId), schedule: getScheduleByTask(result.taskId), events: allEvents() }).toEqual(before);
  expect(writes.mock.calls.filter(([key]) => /chores|schedule|calendar.events/.test(key))).toHaveLength(0);
});

it("still repairs a stale schedule and applies source edits while preserving task overrides", () => {
  const result = synchronizeSourceRoutine(routine);
  if (!result.ok || !result.taskId) throw new Error("Missing task");
  const schedule = getScheduleByTask(result.taskId)!;
  updateSchedule(schedule.id, { title: "Stale title" });
  updateTask(result.taskId, { title: "My instructions", userOverriddenFields: ["title"] });
  vi.advanceTimersByTime(60_000);
  synchronizeSourceRoutine({ ...routine, title: "Updated source title", dueDate: "2026-09-22" });
  expect(getTask(result.taskId)).toMatchObject({ title: "My instructions", dueDate: "2026-09-22" });
  expect(getScheduleByTask(result.taskId)).toMatchObject({ title: "My instructions", dueDate: "2026-09-22" });
  expect(allEvents()[0]).toMatchObject({ title: "Updated source title", startDate: "2026-09-22" });
});
