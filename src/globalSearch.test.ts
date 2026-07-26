// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";

const { eligibility } = vi.hoisted(() => ({ eligibility: vi.fn(() => [
  { moduleId: "module.tasks", allowed: true }, { moduleId: "module.calendar", allowed: true }, { moduleId: "module.setup", allowed: true }, { moduleId: "module.livestock", allowed: true }, { moduleId: "module.garden", allowed: true }, { moduleId: "module.property", allowed: true },
]) }));
vi.mock("./navigationEligibility", () => ({ navigationEligibility: eligibility }));
vi.mock("./taskRepository", () => ({ listTasks: () => [{ id: "task-feed", title: "Feed hens", dueDate: "2026-07-26", detail: "North coop", categoryId: "care", source: "manual", assigneeIds: ["participant:mike"], updatedAt: "2026-07-26T12:00:00.000Z" }] }));
vi.mock("./eventRepository", () => ({ listEvents: () => [{ id: "event-feed", title: "Feed hens", startDate: "2026-07-27", location: "North coop", description: "Morning check", categoryId: "care", source: "manual", participantIds: [], updatedAt: "2026-07-26T12:00:00.000Z" }] }));
vi.mock("./identityModel", () => ({ listIdentityParticipants: () => [{ id: "participant:mike", displayName: "Mike", status: "active", type: "owner", accountId: "owner", updatedAt: "2026-07-26T12:00:00.000Z" }] }));
vi.mock("./livestockDomain", () => ({ loadAnimalRecords: () => [{ id: "animal-hen", name: "Hazel", tag: "H-7", location: "North coop", status: "Healthy", speciesId: "chickens", breedId: "orpington", purposeIds: [] }] }));
vi.mock("./livestockGroups", () => ({ loadLivestockGroups: () => [] }));
vi.mock("./growingAreaStorage", () => ({ loadGrowingAreas: () => [] }));
vi.mock("./gardenRecords", () => ({ listGardenPlans: () => [], listGardenRiskObservations: () => [], listPlacements: () => [], listSpecimens: () => [] }));
vi.mock("./landModel", () => ({ readLandFeatures: () => [] }));
vi.mock("./assetStorage", () => ({ listAssets: () => [] }));
vi.mock("./maintenanceStorage", () => ({ listMaintenanceHistory: () => [], listMaintenancePlans: () => [] }));

import { globalSearchProviders, searchGlobalRecords } from "./globalSearch";

describe("global search providers", () => {
  it("registers stable V1 providers and ranks an exact record match before partial matches", () => {
    expect(globalSearchProviders.map((provider) => provider.id)).toEqual(["tasks-v1", "calendar-v1", "participants-v1", "livestock-v1", "garden-v1", "property-v1"]);
    const state = searchGlobalRecords("Feed hens", null);
    expect(state.freshness).toBe("current");
    expect(state.results.map((item) => item.id)).toEqual(["event-feed", "task-feed"]);
    expect(state.results.every((item) => item.route && item.moduleId && item.recordType)).toBe(true);
  });

  it("filters by permitted module and does not reveal forbidden records or recents", () => {
    eligibility.mockReturnValue([{ moduleId: "module.livestock", allowed: true }]);
    const state = searchGlobalRecords("Hazel", null, "all", ["task-feed"]);
    expect(state.results.map((item) => item.id)).toEqual(["animal-hen"]);
    expect(searchGlobalRecords("", null).reason).toBe("empty");
    eligibility.mockReturnValue([{ moduleId: "module.tasks", allowed: true }, { moduleId: "module.calendar", allowed: true }, { moduleId: "module.setup", allowed: true }, { moduleId: "module.livestock", allowed: true }, { moduleId: "module.garden", allowed: true }, { moduleId: "module.property", allowed: true }]);
  });
});
