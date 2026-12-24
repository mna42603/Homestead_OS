// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";

const { eligibility } = vi.hoisted(() => ({ eligibility: vi.fn(() => [
  { moduleId: "module.tasks", allowed: true }, { moduleId: "module.calendar", allowed: true }, { moduleId: "module.setup", allowed: true }, { moduleId: "module.livestock", allowed: true }, { moduleId: "module.garden", allowed: true }, { moduleId: "module.property", allowed: true },
]) }));
vi.mock("./navigationEligibility", () => ({ navigationEligibility: eligibility }));
vi.mock("./taskRepository", () => ({ listTasks: () => [{ id: "task-feed", title: "Feed hens", dueDate: "2026-07-26", detail: "North coop", categoryId: "care", source: "manual", assigneeIds: ["participant:owner"], updatedAt: "2026-07-26T12:00:00.000Z" }] }));
vi.mock("./eventRepository", () => ({ listEvents: () => [{ id: "event-feed", title: "Feed hens", startDate: "2026-07-27", location: "North coop", description: "Morning check", categoryId: "care", source: "manual", participantIds: [], updatedAt: "2026-07-26T12:00:00.000Z" }] }));
vi.mock("./identityModel", () => ({ listIdentityParticipants: () => [{ id: "participant:owner", displayName: "Owner", status: "active", type: "owner", accountId: "owner", updatedAt: "2026-07-26T12:00:00.000Z" }] }));
vi.mock("./livestockDomain", () => ({ loadAnimalRecords: () => [{ id: "animal-hen", name: "Hazel", tag: "H-7", location: "North coop", status: "Healthy", speciesId: "chickens", breedId: "orpington", purposeIds: [] }] }));
vi.mock("./livestockGroups", () => ({ loadLivestockGroups: () => [] }));
vi.mock("./growingAreaStorage", () => ({ loadGrowingAreas: () => [] }));
vi.mock("./gardenRecords", () => ({ listGardenPlans: () => [], listGardenRiskObservations: () => [], listPlacements: () => [], listSpecimens: () => [] }));
vi.mock("./landModel", () => ({ readLandFeatures: () => [] }));
vi.mock("./assetStorage", () => ({ listAssets: () => [] }));
vi.mock("./maintenanceStorage", () => ({ listMaintenanceHistory: () => [], listMaintenancePlans: () => [] }));

import type { UserAccount } from "./userAccounts";
const owner = { id: "owner", role: "owner" } as UserAccount;
import { productionDataPlatform } from "./dataPlatformRuntime";
import type { DataPage } from "./dataPlatform";
import { ensureGlobalSearchReady, globalSearchOwners, globalSearchProviders, searchGlobalRecords, searchGlobalRecordsWhenReady, searchQueryIssue } from "./globalSearch";

describe("global search providers", () => {
  it("registers stable V1 providers and ranks an exact record match before partial matches", () => {
    expect(globalSearchProviders.map((provider) => provider.id)).toEqual(["tasks-v1", "calendar-v1", "participants-v1", "livestock-v1", "garden-v1", "property-v1"]);
    const state = searchGlobalRecords("Feed hens", owner);
    expect(state.freshness).toBe("current");
    expect(state.results.map((item) => item.id)).toEqual(["event-feed", "task-feed"]);
    expect(state.results.every((item) => item.route && item.moduleId && item.recordType)).toBe(true);
  });

  it("does not expose another participant's records or search while signed out", () => {
    expect(searchGlobalRecords("Feed hens", { id: "worker", role: "employee" } as UserAccount).results).toEqual([]);
    expect(searchGlobalRecords("Feed hens", null).results).toEqual([]);
  });

  it("filters by permitted module and does not reveal forbidden records or recents", () => {
    eligibility.mockReturnValue([{ moduleId: "module.livestock", allowed: true }]);
    const state = searchGlobalRecords("Hazel", owner, "all", ["task-feed"]);
    expect(state.results.map((item) => item.id)).toEqual(["animal-hen"]);
    expect(searchGlobalRecords("", owner).reason).toBe("empty");
    eligibility.mockReturnValue([{ moduleId: "module.tasks", allowed: true }, { moduleId: "module.calendar", allowed: true }, { moduleId: "module.setup", allowed: true }, { moduleId: "module.livestock", allowed: true }, { moduleId: "module.garden", allowed: true }, { moduleId: "module.property", allowed: true }]);
  });

  it("hydrates search owners before the first query so a pasted search can see loaded records", async () => {
    const ensure = vi.spyOn(productionDataPlatform, "ensureOwner").mockResolvedValue();
    const state = vi.spyOn(productionDataPlatform, "state", "get").mockReturnValue("authoritative");
    const paged = vi.spyOn(productionDataPlatform, "usesPagedWork", "get").mockReturnValue(false);
    try {
      await ensureGlobalSearchReady();
      expect(ensure.mock.calls.map(([owner]) => owner)).toEqual([...globalSearchOwners]);
      await expect(searchGlobalRecordsWhenReady("Feed hens", owner)).resolves.toMatchObject({ results: [{ id: "event-feed" }, { id: "task-feed" }] });
    } finally {
      ensure.mockRestore();
      state.mockRestore();
      paged.mockRestore();
    }
  });

  it("searches current work through bounded pages without hydrating Task or Calendar history", async () => {
    const ensure = vi.spyOn(productionDataPlatform, "ensureOwner").mockResolvedValue();
    const state = vi.spyOn(productionDataPlatform, "state", "get").mockReturnValue("authoritative");
    const paged = vi.spyOn(productionDataPlatform, "usesPagedWork", "get").mockReturnValue(true);
    const search = vi.spyOn(productionDataPlatform, "searchRecords").mockImplementation(async ({ owner }) => ({
      items: owner === "tasks"
        ? [{ id: "task-feed", owner: "tasks", payload: { id: "task-feed", title: "Feed hens", dueDate: "2026-07-26", detail: "North coop", done: false, categoryId: "care", source: "manual", assigneeIds: ["participant:owner"] } }]
        : [{ id: "event-feed", owner: "calendar", payload: { id: "event-feed", title: "Feed hens", startDate: "2026-07-27", location: "North coop", description: "Morning check", categoryId: "care", source: "manual", participantIds: [] } }],
      nextCursor: null,
      limit: 30,
      coverage: "filtered",
    } as DataPage));
    try {
      await ensureGlobalSearchReady();
      expect(ensure.mock.calls.map(([owner]) => owner)).toEqual(["identity", "livestock", "garden", "property", "accounting"]);
      await expect(searchGlobalRecordsWhenReady("Feed hens", owner)).resolves.toMatchObject({ results: [{ id: "event-feed" }, { id: "task-feed" }] });
      expect(search.mock.calls.map(([input]) => input.owner)).toEqual(["tasks", "calendar"]);
    } finally {
      ensure.mockRestore();
      state.mockRestore();
      paged.mockRestore();
      search.mockRestore();
    }
  });

  it("keeps server substring matches such as fence within Repair north fence", async () => {
    const ensure = vi.spyOn(productionDataPlatform, "ensureOwner").mockResolvedValue();
    const state = vi.spyOn(productionDataPlatform, "state", "get").mockReturnValue("authoritative");
    const paged = vi.spyOn(productionDataPlatform, "usesPagedWork", "get").mockReturnValue(true);
    const search = vi.spyOn(productionDataPlatform, "searchRecords").mockImplementation(async ({ owner }) => ({
      items: owner === "tasks"
        ? [{ id: "task-fence", owner: "tasks", sourceRecordId: "task-fence", payload: { id: "task-fence", title: "Repair north fence", dueDate: "2026-07-26", detail: "North paddock", done: false, categoryId: "repair", source: "manual", assigneeIds: ["participant:owner"] } }]
        : [],
      nextCursor: null,
      limit: 30,
      coverage: "filtered",
    } as DataPage));
    try {
      await expect(searchGlobalRecordsWhenReady("fence", owner)).resolves.toMatchObject({ results: [{ id: "task-fence", label: "Repair north fence" }] });
    } finally {
      ensure.mockRestore();
      state.mockRestore();
      paged.mockRestore();
      search.mockRestore();
    }
  });

  it("rejects search queries longer than the server 80-character cap", async () => {
    expect(searchQueryIssue("fence")).toBe("");
    expect(searchQueryIssue("x".repeat(81))).toBe("Search is limited to 80 characters.");
    await expect(searchGlobalRecordsWhenReady("x".repeat(81), owner)).resolves.toMatchObject({ results: [], reason: "empty" });
  });
});
