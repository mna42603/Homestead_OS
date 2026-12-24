// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

afterEach(() => vi.useRealTimers());
import { allEvents } from "./eventRepository";
import { saveAnimalRecords, type AnimalIdentity } from "./livestockDomain";
import { createLivestockGroup } from "./livestockGroups";
import {
  createLivestockCareRoutine,
  deleteLivestockCareRoutine,
  listLivestockCareRoutines,
  upcomingLivestockWork,
  updateLivestockCareRoutine,
  type LivestockCareRoutine,
} from "./livestockCareRoutines";
import { completeTaskOccurrence } from "./taskOperations";
import { getTask, listTasks, updateTask, replaceTasks } from "./taskRepository";
import { synchronizeLivestockRecord } from "./moduleScheduleAdapters";
import { loadAnimalRecords } from "./livestockDomain";
import type { Participant } from "./participants";

const animal: AnimalIdentity = {
  schemaVersion: 1, trackingMode: "individual", id: "animal-routine", name: "Dolly",
  speciesId: "goats", breedId: null, purposeIds: ["milk"], tag: "", age: "3 years",
  sex: "Female", location: "North", weight: "120 lb", status: "Healthy", careRoutines: [],
};
const owner: Participant = { id: "owner", accountId: "owner", displayName: "Owner", color: "#345", type: "owner", active: true, updatedAt: "", inactiveLabel: "Owner" };
const baseRoutine = (id: string, outputType: "actionable" | "informational" = "actionable"): Omit<LivestockCareRoutine, "enabled" | "deleted" | "lifecycleHistory"> => ({
  id, kind: "inspection", title: "Inspect animal", description: "Routine inspection",
  dueDate: "2026-08-15", time: "08:00", recurrence: "weekly", intervalDays: null,
  recurrenceEndDate: null, recurrenceCount: 4, reminderMinutes: 60, assigneeIds: [],
  outputType, visibility: "household", verificationRequired: true,
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-08-01T12:00:00Z"));
  localStorage.clear();
  sessionStorage.clear();
  saveAnimalRecords([animal], localStorage);
  createLivestockGroup({
    name: "Doe herd", groupType: "herd", composition: [{ speciesId: "goats", breedId: null, count: 5 }],
    sexDistribution: { female: 5, male: 0, unknown: 0 }, ageRange: { minimum: 1, maximum: 5, unit: "years" },
    hatchRange: null, purposeIds: ["milk"], status: "active", source: "Opening", location: "North", careRoutines: [],
  }, { operationId: "open-routine-herd", groupId: "group-routine" }, localStorage);
});

describe("configurable livestock care routine lifecycle", () => {
  it.each(["merged", "closed"])("retires future group care when a group is %s without deleting history", status => {
    const source = { id: "group-lifecycle", status: "active", careRoutines: [{ ...baseRoutine("future-care"), outputType: "both" as const }] };
    synchronizeLivestockRecord(source);
    const task = listTasks({})[0], event = allEvents()[0];
    synchronizeLivestockRecord({ ...source, status });
    expect(getTask(task.id)).toMatchObject({ archived: true, sourceEnabled: false });
    expect(allEvents().find(item => item.id === event.id)?.archived).toBe(true);
    synchronizeLivestockRecord({ ...source, status });
    expect(listTasks({})).toHaveLength(1);
    expect(allEvents()).toHaveLength(1);
  });

  it("preserves a rejected task's rework state when source work is refreshed", () => {
    createLivestockCareRoutine({ type: "animal", id: animal.id }, { ...baseRoutine("review-state"), recurrence: "none" }, localStorage);
    const task = listTasks({})[0];
    updateTask(task.id, { status: "needs_rework" });
    synchronizeLivestockRecord(loadAnimalRecords(localStorage)[0]);
    expect(getTask(task.id)?.status).toBe("needs_rework");
  });
  it("preserves advanced recurrence dates across reordered storage, resync, disable, and re-enable", () => {
    const target = { type: "animal" as const, id: animal.id };
    createLivestockCareRoutine(target, { ...baseRoutine("daily-reload"), recurrence: "daily", verificationRequired: false }, localStorage);
    const original = listTasks({})[0];
    expect(completeTaskOccurrence(original.id, { actorId: owner.id, participants: [owner], surface: "calendar" })).toMatchObject({ ok: true });
    const completed = getTask(original.id)!;
    const next = listTasks({}).find(item => item.occurrenceNumber === 2)!;
    expect(next.dueDate).toBe("2026-08-16");
    replaceTasks([...listTasks({})].reverse());
    expect(synchronizeLivestockRecord(loadAnimalRecords(localStorage)[0])).toEqual([expect.objectContaining({ ok: true })]);
    expect(getTask(next.id)?.dueDate).toBe("2026-08-16");
    expect(getTask(original.id)?.completionHistory).toEqual(completed.completionHistory);
    updateLivestockCareRoutine(target, "daily-reload", { enabled: false }, "Pause care", localStorage);
    expect(getTask(next.id)).toMatchObject({ archived: true, sourceEnabled: false });
    expect(getTask(original.id)).toMatchObject({ done: true, archived: false });
    updateLivestockCareRoutine(target, "daily-reload", { enabled: true }, "Resume care", localStorage);
    expect(getTask(next.id)).toMatchObject({ dueDate: "2026-08-16", archived: false, seriesArchived: false });
    expect(completeTaskOccurrence(next.id, { actorId: owner.id, participants: [owner], surface: "calendar" })).toMatchObject({ ok: true });
    expect(listTasks({}).find(item => item.occurrenceNumber === 3)?.dueDate).toBe("2026-08-17");
  });
  it("does not create routines or outputs merely because livestock records exist", () => {
    expect(listLivestockCareRoutines({ type: "animal", id: animal.id }, localStorage)).toEqual([]);
    expect(listTasks({})).toEqual([]);
    expect(allEvents()).toEqual([]);
  });

  it("creates exactly one configured output with stable source, routine, and occurrence IDs", () => {
    const first = createLivestockCareRoutine({ type: "animal", id: animal.id }, baseRoutine("inspect-1"), localStorage);
    const replay = createLivestockCareRoutine({ type: "animal", id: animal.id }, { ...baseRoutine("inspect-1"), title: "Ignored replay" }, localStorage);
    const tasks = listTasks({});

    expect(first).toMatchObject({ ok: true, replayed: false });
    expect(replay).toMatchObject({ ok: true, replayed: true });
    expect(tasks).toHaveLength(1);
    expect(allEvents()).toHaveLength(0);
    expect(tasks[0]).toMatchObject({ source: "livestock", sourceRecordId: animal.id, sourceRoutineId: "inspect-1", verificationRequired: true, recurrence: "weekly", reminderMinutes: 60 });
    expect(tasks[0].occurrenceId).toBeTruthy();
  });

  it("updates shared source fields without replacing IDs or user overrides", () => {
    createLivestockCareRoutine({ type: "animal", id: animal.id }, baseRoutine("inspect-update"), localStorage);
    const task = listTasks({})[0];
    updateTask(task.id, { title: "My overridden title", userOverriddenFields: ["title"] });
    const updated = updateLivestockCareRoutine({ type: "animal", id: animal.id }, "inspect-update", {
      title: "Source title", dueDate: "2026-08-20", reminderMinutes: 15,
    }, "Schedule changed", localStorage);
    const saved = getTask(task.id);

    expect(updated).toMatchObject({ ok: true, routine: { dueDate: "2026-08-20" } });
    expect(saved).toMatchObject({ id: task.id, occurrenceId: task.occurrenceId, title: "My overridden title", dueDate: "2026-08-20", reminderMinutes: 15, syncStatus: "overridden" });
    expect(listTasks({})).toHaveLength(1);
  });

  it("supports informational group routines and upcoming work projections", () => {
    createLivestockCareRoutine({ type: "group", id: "group-routine" }, baseRoutine("water-check", "informational"), localStorage);
    const work = upcomingLivestockWork("group-routine", "2026-08-01");

    expect(listTasks({})).toHaveLength(0);
    expect(allEvents()).toHaveLength(1);
    expect(work).toMatchObject({ tasks: [], events: [expect.objectContaining({ sourceRoutineId: "water-check" })] });
  });

  it("reuses known livestock context and preserves completed work when routine instructions change", () => {
    const target = { type: "animal" as const, id: animal.id };
    createLivestockCareRoutine(target, { ...baseRoutine("context-care"), recurrence: "none", verificationRequired: false }, localStorage);
    const task = listTasks()[0];
    expect(task.workInstructions).toContain("Dolly");
    expect(task.workInstructions).toContain("North");
    expect(completeTaskOccurrence(task.id, { actorId: owner.id, participants: [owner], surface: "module" }).ok).toBe(true);
    const before = getTask(task.id)!;
    updateLivestockCareRoutine(target, "context-care", { description: "New instructions" }, "Changed future care", localStorage);
    expect(getTask(task.id)).toMatchObject({ done: true, status: "completed", workInstructions: before.workInstructions, completionHistory: before.completionHistory });
    expect(listTasks()).toHaveLength(1);
  });

  it("disables future work and deletes routines without losing completed task history", () => {
    createLivestockCareRoutine({ type: "animal", id: animal.id }, { ...baseRoutine("completed-care"), verificationRequired: false, assigneeIds: ["owner"], visibility: "assigned" }, localStorage);
    const completedTask = listTasks({})[0];
    expect(completeTaskOccurrence(completedTask.id, { actorId: "owner", participants: [owner], surface: "livestock" as never }).ok).toBe(true);
    const deleted = deleteLivestockCareRoutine({ type: "animal", id: animal.id }, "completed-care", "Routine retired", localStorage);

    expect(deleted).toMatchObject({ ok: true, routine: { enabled: false, deleted: true } });
    expect(getTask(completedTask.id)?.completionHistory).toHaveLength(1);
    expect(getTask(completedTask.id)?.done).toBe(true);
    expect(listLivestockCareRoutines({ type: "animal", id: animal.id }, localStorage)[0].lifecycleHistory.map((item) => item.action)).toEqual(["created", "deleted"]);

    createLivestockCareRoutine({ type: "animal", id: animal.id }, baseRoutine("disabled-care"), localStorage);
    const future = listTasks({}).find((task) => task.sourceRoutineId === "disabled-care")!;
    updateLivestockCareRoutine({ type: "animal", id: animal.id }, "disabled-care", { enabled: false }, "Season ended", localStorage);
    expect(getTask(future.id)).toMatchObject({ archived: true, sourceEnabled: false, syncStatus: "disabled" });
  });

  it("asks for the visible title instead of an internal stable ID", () => {
    const result = createLivestockCareRoutine({ type: "animal", id: animal.id }, { ...baseRoutine("missing-title"), title: "" }, localStorage);
    expect(result).toEqual({ ok: false, error: "Enter a title." });
  });
});
