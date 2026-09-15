// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { archiveTask, createTask, getTask, listTasks, removeTask, restoreTask, updateTask } from "./taskRepository";
import { archiveEvent, createEvent, getEvent, listEvents, removeEvent, restoreEvent, updateEvent } from "./eventRepository";
import { categories, category } from "./categories";
import { defineRepositoryLifecycleContract } from "./repositoryTestContracts";

beforeEach(() => localStorage.clear());

describe("task repository CRUD", () => {
  it.each(categories.filter(item => item.task))("creates, edits, archives, restores, and removes category $id", item => {
    const task = createTask({ id: `synthetic:${item.id}`, title: `Synthetic ${item.id}`, categoryId: item.id, done: false, source: "manual" });
    expect(getTask(task.id)?.categoryId).toBe(item.id);
    updateTask(task.id, { title: "Edited synthetic task" });
    expect(getTask(task.id)?.title).toBe("Edited synthetic task");
    archiveTask(task.id); restoreTask(task.id);
    expect(removeTask(task.id)).toEqual({ ok: true });
    expect(getTask(task.id)).toBeNull();
  });
  it("persists fields and filters", () => {
    const task = createTask({ id: "task-a", title: "Inspect fence", description: "North line", detail: "North line", done: false, dueDate: "2026-07-20", dueTime: "09:00", time: "09:00", assigneeIds: ["member-1"], categoryId: "inspection", priority: "high", visibility: "assigned", estimatedMinutes: 45, reminderMinutes: 60, recurrence: "weekly", source: "manual" });
    expect(getTask(task.id)?.assigneeIds).toEqual(["member-1"]);
    updateTask(task.id, { assigneeIds: [], dueTime: "10:00" });
    expect(getTask(task.id)?.dueTime).toBe("10:00");
    expect(listTasks({ categoryId: "inspection", unassigned: true })).toHaveLength(1);
  });

  defineRepositoryLifecycleContract({
    name: "task repository",
    create: () => createTask({ id: "task-lifecycle", title: "Lifecycle task", done: false, source: "manual" }),
    get: getTask,
    listActive: () => listTasks({ archived: false }),
    listArchived: () => listTasks({ archived: true }),
    archive: archiveTask,
    restore: restoreTask,
    remove: removeTask,
  });

  it("protects completed history", () => {
    createTask({ id: "done", title: "Done", done: true, source: "manual" });
    expect(removeTask("done")).toEqual({ ok: false, reason: "history-protected" });
  });
});

describe("calendar event repository CRUD", () => {
  const input = { title: "Vet visit", description: "Annual visit", categoryId: "appointment", startDate: "2026-07-21", startTime: "13:00", endDate: "2026-07-21", endTime: "14:00", allDay: false, participantIds: ["member-1"], visibility: "household" as const, recurrence: "none" as const, reminderMinutes: 60, source: "manual" as const, sourceRecordId: null, sourceRoutineId: null, generated: false, linkedTaskIds: [], location: "Barn" };

  it.each(categories.filter(item => item.event))("creates, edits, archives, restores, and removes event category $id", item => {
    const event = createEvent({ ...input, categoryId: item.id });
    expect(getEvent(event.id)?.categoryId).toBe(item.id);
    updateEvent(event.id, { location: "Synthetic updated location" });
    expect(getEvent(event.id)?.location).toBe("Synthetic updated location");
    archiveEvent(event.id); restoreEvent(event.id);
    expect(removeEvent(event.id)).toEqual({ ok: true });
    expect(getEvent(event.id)).toBeNull();
  });

  it("creates and edits standalone events", () => {
    const event = createEvent(input);
    expect(getEvent(event.id)?.participantIds).toEqual(["member-1"]);
    updateEvent(event.id, { location: "Clinic" });
    expect(getEvent(event.id)?.location).toBe("Clinic");
  });

  defineRepositoryLifecycleContract({
    name: "calendar event repository",
    create: () => createEvent(input),
    get: getEvent,
    listActive: () => listEvents(),
    listArchived: () => listEvents(true),
    archive: archiveEvent,
    restore: restoreEvent,
    remove: removeEvent,
  });

  it("protects generated and linked events", () => {
    const generated = createEvent({ ...input, generated: true });
    expect(removeEvent(generated.id)).toEqual({ ok: false, reason: "protected" });
    const linked = createEvent({ ...input, linkedTaskIds: ["task-a"] });
    expect(removeEvent(linked.id)).toEqual({ ok: false, reason: "protected" });
  });
});

describe("shared categories", () => {
  it("uses stable applicability metadata", () => {
    expect(categories.filter((item) => item.task).every((item) => item.id)).toBe(true);
    expect(category("appointment").event).toBe(true);
    expect(category("unknown").id).toBe("general");
  });
});
