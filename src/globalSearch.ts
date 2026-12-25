import { listEvents } from "./eventRepository";
import { listGardenPlans, listGardenRiskObservations, listPlacements, listSpecimens } from "./gardenRecords";
import { loadGrowingAreas } from "./growingAreaStorage";
import { listIdentityParticipants } from "./identityModel";
import { readLandFeatures } from "./landModel";
import { loadAnimalRecords } from "./livestockDomain";
import { loadLivestockGroups } from "./livestockGroups";
import { listMaintenanceHistory, listMaintenancePlans } from "./maintenanceStorage";
import { navigationEligibility } from "./navigationEligibility";
import { listTasks } from "./taskRepository";
import { listAssets } from "./assetStorage";
import type { UserAccount } from "./userAccounts";
import type { DataOwner, DataRecord } from "./dataPlatform";
import { productionDataPlatform } from "./dataPlatformRuntime";
import { migrateTask, type LegacyTask } from "./taskDomain";

export type GlobalSearchModule = "module.tasks" | "module.calendar" | "module.setup" | "module.livestock" | "module.garden" | "module.property";
export type GlobalSearchRecordType = "task" | "calendar-event" | "participant" | "animal" | "livestock-group" | "livestock-record" | "growing-area" | "garden-plan" | "placement" | "garden-observation" | "property-location" | "asset" | "maintenance-plan" | "maintenance-history";
export type GlobalSearchResult = { id: string; moduleId: GlobalSearchModule; recordType: GlobalSearchRecordType; route: string; label: string; summary: string; keywords: string[]; updatedAt?: string; open?: () => void };
export type GlobalSearchFilter = GlobalSearchModule | "all";
export type GlobalSearchState = { results: GlobalSearchResult[]; freshness: "current" | "unavailable"; reason: "ready" | "empty" | "offline" | "unavailable" | "unauthorized" };
export type SearchProvider = { id: string; moduleId: GlobalSearchModule; capabilityId: string; recordTypes: readonly GlobalSearchRecordType[]; search: () => GlobalSearchResult[] };

const lower = (value: string) => value.toLocaleLowerCase();
const safe = (...values: Array<string | null | undefined>) => values.filter((value): value is string => Boolean(value?.trim())).map((value) => value.trim());
const moduleRoute: Record<GlobalSearchModule, string> = { "module.tasks": "tasks", "module.calendar": "calendar", "module.setup": "setup/users", "module.livestock": "livestock", "module.garden": "garden", "module.property": "property" };
const result = (item: Omit<GlobalSearchResult, "keywords"> & { keywords?: string[] }): GlobalSearchResult => ({ ...item, keywords: safe(item.label, item.summary, ...(item.keywords ?? [])) });

export const globalSearchProviders: readonly SearchProvider[] = [
  { id: "tasks-v1", moduleId: "module.tasks", capabilityId: "capability.task-lifecycle", recordTypes: ["task"], search: () => listTasks({ archived: false }).map((task) => result({ id: task.id, moduleId: "module.tasks", recordType: "task", route: "tasks", label: task.title, summary: safe(task.dueDate, task.detail).join(" · "), keywords: safe(task.categoryId, task.source, ...task.assigneeIds), updatedAt: task.updatedAt, open: () => { sessionStorage.setItem("hearthland.open-task", task.id); window.dispatchEvent(new Event("hearthland-open-task")); } })) },
  { id: "calendar-v1", moduleId: "module.calendar", capabilityId: "capability.calendar-events", recordTypes: ["calendar-event"], search: () => listEvents(false).map((event) => result({ id: event.id, moduleId: "module.calendar", recordType: "calendar-event", route: "calendar", label: event.title, summary: safe(event.startDate, event.location, event.description).join(" · "), keywords: safe(event.categoryId, event.source, ...event.participantIds), updatedAt: event.updatedAt })) },
  { id: "participants-v1", moduleId: "module.setup", capabilityId: "capability.users-access", recordTypes: ["participant"], search: () => listIdentityParticipants().filter((participant) => participant.status === "active").map((participant) => result({ id: participant.id, moduleId: "module.setup", recordType: "participant", route: "setup/users", label: participant.displayName, summary: `${participant.type} participant`, keywords: safe(participant.accountId, participant.type), updatedAt: participant.updatedAt })) },
  { id: "livestock-v1", moduleId: "module.livestock", capabilityId: "capability.livestock-records", recordTypes: ["animal", "livestock-group", "livestock-record"], search: () => [
    ...loadAnimalRecords().map((animal) => result({ id: animal.id, moduleId: "module.livestock", recordType: "animal", route: "animal-profile", label: animal.name, summary: safe(animal.tag, animal.location, animal.status).join(" · "), keywords: safe(animal.tag, animal.speciesId, animal.breedId, animal.location, ...animal.purposeIds), open: () => sessionStorage.setItem("hearthland.open-animal", animal.id) })),
    ...loadLivestockGroups().filter((group) => !["closed", "merged"].includes(group.status)).map((group) => result({ id: group.id, moduleId: "module.livestock", recordType: "livestock-group", route: "livestock", label: group.name, summary: safe(group.groupType, group.location, group.status).join(" · "), keywords: safe(group.location, group.groupType, ...group.purposeIds, ...group.composition.map((item) => item.speciesId)), updatedAt: group.updatedAt })),
  ] },
  { id: "garden-v1", moduleId: "module.garden", capabilityId: "capability.growing-areas", recordTypes: ["growing-area", "garden-plan", "placement", "garden-observation"], search: () => [
    ...loadGrowingAreas().map((area) => result({ id: area.id, moduleId: "module.garden", recordType: "growing-area", route: "garden", label: area.name, summary: safe(area.status, area.description).join(" · "), keywords: safe(area.typeId, ...area.tags), updatedAt: area.updatedAt, open: () => sessionStorage.setItem("hearthland.open-growing-area", area.id) })),
    ...listGardenPlans().filter((plan) => ["accepted", "active", "completed"].includes(plan.status)).map((plan) => result({ id: plan.id, moduleId: "module.garden", recordType: "garden-plan", route: "garden", label: plan.cropId, summary: `${plan.status} plan · ${plan.season}`, keywords: safe(plan.varietyId, plan.growingAreaId, plan.propagationMethodId, plan.placementLabel), updatedAt: plan.updatedAt })),
    ...listPlacements().filter((placement) => !placement.archivedAt && !["removed", "failed"].includes(placement.status)).map((placement) => result({ id: placement.id, moduleId: "module.garden", recordType: "placement", route: "garden", label: placement.cropId, summary: `${placement.status} placement · ${placement.scopeLabel}`, keywords: safe(placement.varietyId, placement.growingAreaId, placement.scopeLabel), updatedAt: placement.updatedAt })),
    ...listGardenRiskObservations().map((observation) => result({ id: observation.id, moduleId: "module.garden", recordType: "garden-observation", route: "garden", label: observation.riskId ?? "Garden observation", summary: observation.notes, keywords: safe(observation.growingAreaId, ...observation.symptomTags), updatedAt: observation.updatedAt })),
    ...listSpecimens().filter((specimen) => !specimen.archivedAt && specimen.status !== "archived").map((specimen) => result({ id: specimen.id, moduleId: "module.garden", recordType: "garden-observation", route: "garden", label: specimen.tag || specimen.plantId, summary: `${specimen.status} specimen · ${specimen.locationLabel}`, keywords: safe(specimen.plantId, specimen.varietyId, specimen.locationLabel), updatedAt: specimen.updatedAt })),
  ] },
  { id: "property-v1", moduleId: "module.property", capabilityId: "capability.property-assets", recordTypes: ["property-location", "asset", "maintenance-plan", "maintenance-history"], search: () => [
    ...readLandFeatures().filter((location) => !location.archivedAt && location.active).map((location) => result({ id: location.id, moduleId: "module.property", recordType: "property-location", route: "landmap", label: location.name, summary: safe(location.type, location.description).join(" · "), keywords: safe(location.subtype, ...location.aliases), updatedAt: location.updatedAt, open: () => sessionStorage.setItem("hearthland.open-location", location.id) })),
    ...listAssets().map((asset) => result({ id: asset.id, moduleId: "module.property", recordType: "asset", route: "property", label: asset.name, summary: safe(asset.currentLocation, asset.lifecycleStatus, asset.conditionRating).join(" · "), keywords: safe(asset.assetTag, asset.assetTypeId, asset.manufacturer, asset.model), updatedAt: asset.updatedAt, open: () => sessionStorage.setItem("hearthland.open-asset", asset.id) })),
    ...listMaintenancePlans(undefined, false).map((plan) => result({ id: plan.id, moduleId: "module.property", recordType: "maintenance-plan", route: "property", label: plan.title, summary: safe(plan.nextDueDate, plan.priority, plan.intervalType).join(" · "), keywords: safe(plan.assetId, plan.categoryId), updatedAt: plan.updatedAt })),
    ...listMaintenanceHistory().map((history) => result({ id: history.id, moduleId: "module.property", recordType: "maintenance-history", route: "property", label: "Completed maintenance", summary: safe(history.completedAt.slice(0, 10), history.notes).join(" · "), keywords: safe(history.assetId, history.planId), updatedAt: history.completedAt })),
  ] },
];

function score(item: GlobalSearchResult, query: string) {
  const normalized = lower(query.trim());
  const label = lower(item.label);
  const words = normalized.split(/\s+/).filter(Boolean);
  if (!normalized) return 0;
  if (label === normalized) return 0;
  if (item.keywords.some((keyword) => lower(keyword) === normalized)) return 1;
  if (label.startsWith(normalized)) return 2;
  if (item.keywords.some((keyword) => lower(keyword).startsWith(normalized))) return 3;
  if (words.every((word) => lower(item.keywords.join(" ")).includes(word))) return 4;
  if (lower(item.label).includes(normalized) || lower(item.summary).includes(normalized) || item.keywords.some((keyword) => lower(keyword).includes(normalized))) return 5;
  return Number.POSITIVE_INFINITY;
}

export const SEARCH_QUERY_MAX = 80;
export function searchQueryIssue(query: string) {
  return query.trim().length > SEARCH_QUERY_MAX ? `Search is limited to ${SEARCH_QUERY_MAX} characters.` : "";
}

export const globalSearchOwners: readonly DataOwner[] = ["identity", "tasks", "calendar", "scheduling", "livestock", "garden", "property", "accounting"];
export const boundedSearchOwners: readonly DataOwner[] = ["identity", "livestock", "garden", "property", "accounting"];
export const globalSearchStoreEvents = ["hearthland-data-owner-change", "hearthland-task-change", "hearthland-calendar-change", "hearthland-schedule-change", "hearthland-garden-records-change", "hearthland-assets-change", "hearthland-land-change", "hearthland-maintenance-change", "hearthland-identity-change"] as const;
const SEARCH_PAGE_LIMIT = 30;
const SEARCH_PAGE_CAP = 4;

export async function ensureGlobalSearchReady() {
  if (productionDataPlatform.state !== "authoritative" && productionDataPlatform.state !== "blocked") return;
  const owners = productionDataPlatform.usesPagedWork ? boundedSearchOwners : globalSearchOwners;
  await Promise.all(owners.map((owner) => productionDataPlatform.ensureOwner(owner)));
}

async function searchOwnerPages(owner: "tasks" | "calendar", term: string) {
  const records: DataRecord[] = [];
  let afterId: string | undefined;
  for (let page = 0; page < SEARCH_PAGE_CAP; page++) {
    const result = await productionDataPlatform.searchRecords({ owner, search: term, limit: SEARCH_PAGE_LIMIT, ...(afterId ? { afterId } : {}) });
    records.push(...result.items);
    if (!result.nextCursor) break;
    afterId = result.nextCursor;
  }
  return records;
}

function taskResult(record: DataRecord): GlobalSearchResult {
  const task = migrateTask(record.payload as LegacyTask);
  return result({ id: task.id, moduleId: "module.tasks", recordType: "task", route: "tasks", label: task.title, summary: safe(task.dueDate, task.detail).join(" · "), keywords: safe(task.categoryId, task.source, ...task.assigneeIds), updatedAt: task.updatedAt, open: () => { sessionStorage.setItem("hearthland.open-task", task.id); window.dispatchEvent(new Event("hearthland-open-task")); } });
}

function eventResult(record: DataRecord): GlobalSearchResult {
  const event = record.payload as { id?: string; title?: string; startDate?: string; location?: string; description?: string; categoryId?: string; source?: string; participantIds?: string[]; updatedAt?: string };
  return result({ id: String(event.id ?? record.sourceRecordId ?? record.id), moduleId: "module.calendar", recordType: "calendar-event", route: "calendar", label: event.title ?? "Calendar event", summary: safe(event.startDate, event.location, event.description).join(" · "), keywords: safe(event.categoryId, event.source, ...(event.participantIds ?? [])), updatedAt: event.updatedAt });
}

async function readSearchAfterHydration(query: string, account: UserAccount | null, filter: GlobalSearchFilter, recentIds: readonly string[]) {
  try {
    return searchGlobalRecords(query, account, filter, recentIds);
  } catch (reason) {
    if (reason instanceof Promise) {
      await reason;
      return searchGlobalRecords(query, account, filter, recentIds);
    }
    throw reason;
  }
}

export async function searchGlobalRecordsWhenReady(query: string, account: UserAccount | null, filter: GlobalSearchFilter = "all", recentIds: readonly string[] = []): Promise<GlobalSearchState> {
  await ensureGlobalSearchReady();
  if (searchQueryIssue(query)) return { results: [], freshness: "current", reason: "empty" };
  if (!productionDataPlatform.usesPagedWork || !query.trim()) return readSearchAfterHydration(query, account, filter, recentIds);
  const local = await readSearchAfterHydration(query, account, filter, recentIds);
  if (local.reason === "unauthorized") return local;
  const work: GlobalSearchResult[] = [];
  if (filter === "all" || filter === "module.tasks") work.push(...(await searchOwnerPages("tasks", query.trim())).map(taskResult));
  if (filter === "all" || filter === "module.calendar") work.push(...(await searchOwnerPages("calendar", query.trim())).map(eventResult));
  const others = local.results.filter((item) => item.recordType !== "task" && item.recordType !== "calendar-event");
  const ranked = (item: GlobalSearchResult, fallback: number) => {
    const value = score(item, query);
    return Number.isFinite(value) ? value : fallback;
  };
  const results = [...work.map((item) => ({ item, score: ranked(item, 5) })), ...others.map((item) => ({ item, score: score(item, query) })).filter((item) => Number.isFinite(item.score))].sort((left, right) => left.score - right.score || left.item.label.localeCompare(right.item.label) || left.item.id.localeCompare(right.item.id)).map((item) => item.item).slice(0, 30);
  return { results, freshness: "current", reason: results.length ? "ready" : "empty" };
}

export function searchGlobalRecords(query: string, account: UserAccount | null, filter: GlobalSearchFilter = "all", recentIds: readonly string[] = []): GlobalSearchState {
  const eligible = new Set(navigationEligibility(account).filter((item) => item.allowed).map((item) => item.moduleId));
  const manager = account?.role === "owner" || account?.role === "parent";
  if (!account) return { results: [], freshness: "current", reason: "unauthorized" };
  const pagedWork = productionDataPlatform.usesPagedWork;
  const allowedProviders = globalSearchProviders.filter((provider) => (manager || ["module.tasks", "module.calendar"].includes(provider.moduleId)) && eligible.has(provider.moduleId) && (filter === "all" || provider.moduleId === filter) && !(pagedWork && ["tasks-v1", "calendar-v1"].includes(provider.id)));
  if (!allowedProviders.length && !(pagedWork && (filter === "all" || filter === "module.tasks" || filter === "module.calendar") && (manager || eligible.has("module.tasks") || eligible.has("module.calendar")))) return { results: [], freshness: "current", reason: "unauthorized" };
  const own = listIdentityParticipants().find(participant => participant.accountId === account.id);
  if (!manager && own?.status !== "active") return { results: [], freshness: "current", reason: "unauthorized" };
  const participantId = own?.id ?? account.id;
  const taskIds = new Set(manager || pagedWork ? [] : listTasks({ archived: false }).filter(task => task.assigneeIds.includes(participantId) || task.creatorId === participantId || (account.role === "child" && task.visibility === "household")).map(task => task.id));
  const eventIds = new Set(manager || pagedWork ? [] : listEvents(false).filter(event => event.participantIds.includes(participantId) || (account.role === "child" && event.visibility === "household")).map(event => event.id));
  const records = allowedProviders.flatMap((provider) => provider.search()).filter(item => manager || pagedWork || (item.recordType === "task" && taskIds.has(item.id)) || (item.recordType === "calendar-event" && eventIds.has(item.id)));
  if (!query.trim()) {
    const recent = records.filter((item) => recentIds.includes(item.id)).sort((left, right) => recentIds.indexOf(left.id) - recentIds.indexOf(right.id)).slice(0, 8);
    return { results: recent, freshness: "current", reason: recent.length ? "ready" : "empty" };
  }
  const results = records.map((item) => ({ item, score: score(item, query) })).filter((item) => Number.isFinite(item.score)).sort((left, right) => left.score - right.score || left.item.label.localeCompare(right.item.label) || left.item.id.localeCompare(right.item.id)).map((item) => item.item).slice(0, 30);
  return { results, freshness: "current", reason: results.length ? "ready" : "empty" };
}

export function globalSearchModuleLabel(moduleId: GlobalSearchModule) { return moduleId.replace("module.", "").replace(/^./, (letter) => letter.toUpperCase()); }
export function globalSearchRecordLabel(recordType: GlobalSearchRecordType) { return recordType.replaceAll("-", " "); }
export const globalSearchRouteForModule = (moduleId: GlobalSearchModule) => moduleRoute[moduleId];
