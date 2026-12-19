import { productionDataPlatform } from "./dataPlatformRuntime";
import type { DataOwner } from "./dataPlatform";
import { LIVESTOCK_ANIMALS_KEY, LIVESTOCK_GROUPS_KEY, LIVESTOCK_INCUBATION_KEY, LIVESTOCK_MOVEMENTS_KEY, LIVESTOCK_PRODUCTION_KEY, LIVESTOCK_PRODUCTION_CORRECTIONS_KEY } from "./livestockStorage";

const sources: Array<[DataOwner, string]> = [
  ["property", "hearthland.property.maintenance.v1"],
  ["tasks", "homestead.chores.v1"],
  ["calendar", "hearthland.calendar.events.v1"],
  ...[LIVESTOCK_ANIMALS_KEY, LIVESTOCK_GROUPS_KEY, LIVESTOCK_INCUBATION_KEY, LIVESTOCK_MOVEMENTS_KEY, LIVESTOCK_PRODUCTION_KEY, LIVESTOCK_PRODUCTION_CORRECTIONS_KEY].map(key => ["livestock", key] as [DataOwner, string]),
];
// Retained snapshots and completed/archived work still protect stable identity.
function containsId(value: unknown, id: string): boolean {
  if (value === id) return true;
  if (Array.isArray(value)) return value.some(item => containsId(item, id));
  return Boolean(value && typeof value === "object" && Object.values(value).some(item => containsId(item, id)));
}
export function hasOperationalAssetReferences(id: string, storage: Pick<Storage, "getItem">): boolean {
  return sources.some(([owner, key]) => {
    const authoritative = typeof localStorage !== "undefined" && storage === localStorage
      ? productionDataPlatform.readSourceCollection(owner, key) : null;
    if (authoritative !== null) return containsId(authoritative, id);
    try { return containsId(JSON.parse(storage.getItem(key) ?? "null"), id); }
    catch { return true; } // Unreadable references cannot establish that an asset is unused.
  });
}
