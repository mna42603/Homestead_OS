// @vitest-environment jsdom

import { afterEach, describe, expect, it } from "vitest";
import { measurement } from "./agricultureMeasurements";
import { allEvents } from "./eventRepository";
import { compatibleReassignmentTargets, inspectGrowingAreaDependencies, reassignGrowingAreaDependencies } from "./growingAreaLifecycle";
import { createGrowingArea, loadGrowingAreas, type GrowingAreaDraft } from "./growingAreaStorage";
import { loadSchedule } from "./scheduling";
import { listTasks } from "./taskRepository";

afterEach(() => localStorage.clear());
const areaDraft = (id: string, name: string): GrowingAreaDraft => ({ id, homesteadId: "home", name, description: "", typeId: "wood-raised-bed", status: "active", shape: "rectangle", dimensions: { length: measurement(8, "ft", "length"), width: measurement(4, "ft", "length"), depth: measurement(12, "in", "length") }, quantity: 1, capacity: null, parentAreaId: null, mapLocationId: null, attributes: { "sun-exposure": "full-sun" }, tags: [], userOverrides: {} });

describe("growing-area dependency lifecycle", () => {
  it("summarizes protected history and reassigns only eligible future shared records", () => {
    createGrowingArea(areaDraft("source", "Source bed")); createGrowingArea(areaDraft("target", "Target bed"));
    localStorage.setItem("homestead.chores.v1", JSON.stringify([
      { id: "future-task", title: "Future task", done: false, dueDate: "2099-01-01", source: "garden", sourceRecordId: "source" },
      { id: "done-task", title: "Completed task", done: true, dueDate: "2000-01-01", source: "garden", sourceRecordId: "source" },
    ]));
    localStorage.setItem("hearthland.calendar.events.v1", JSON.stringify([
      { id: "future-event", title: "Future event", startDate: "2099-01-01", source: "garden", sourceRecordId: "source" },
      { id: "past-event", title: "Past event", startDate: "2000-01-01", source: "garden", sourceRecordId: "source" },
    ]));
    localStorage.setItem("hearthland.schedule.v2", JSON.stringify([
      { id: "future-schedule", title: "Future schedule", dueDate: "2099-01-01", source: "garden", sourceRecordId: "source" },
      { id: "done-schedule", title: "Done schedule", dueDate: "2000-01-01", state: "completed", source: "garden", sourceRecordId: "source" },
    ]));
    const dependencies = inspectGrowingAreaDependencies("source");
    expect(dependencies.filter((item) => item.protected)).toHaveLength(3);
    expect(dependencies.filter((item) => item.reassignable)).toHaveLength(3);
    const source = loadGrowingAreas().find((area) => area.id === "source")!;
    expect(compatibleReassignmentTargets(source).map((area) => area.id)).toEqual(["target"]);
    expect(reassignGrowingAreaDependencies("source", "target")).toEqual({ ok: true, moved: 3, preserved: 3 });
    expect(listTasks({}).find((item) => item.id === "future-task")?.sourceRecordId).toBe("target");
    expect(listTasks({}).find((item) => item.id === "done-task")?.sourceRecordId).toBe("source");
    expect(allEvents().find((item) => item.id === "future-event")?.sourceRecordId).toBe("target");
    expect(allEvents().find((item) => item.id === "past-event")?.sourceRecordId).toBe("source");
    expect(loadSchedule().find((item) => item.id === "future-schedule")?.sourceRecordId).toBe("target");
    expect(loadSchedule().find((item) => item.id === "done-schedule")?.sourceRecordId).toBe("source");
    expect(inspectGrowingAreaDependencies("source").every((item) => item.protected)).toBe(true);
  });
});
