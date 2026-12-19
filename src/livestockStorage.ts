import { productionDataPlatform } from "./dataPlatformRuntime";

// Domain adapters must not turn shared identity/settings access into raw browser
// storage. Preserve injected stores in tests, but use the shared authority live.
export const livestockAuthorityStorage = (storage: Pick<Storage, "getItem" | "setItem">) => storage === livestockStorage ? globalThis.localStorage : storage;

export const LIVESTOCK_ANIMALS_KEY = "homestead.livestock.animals.full";
export const LIVESTOCK_HISTORY_KEY = "homestead.livestock.history.v1";
export const LIVESTOCK_GROUPS_KEY = "homestead.livestock.groups.v1";
export const LIVESTOCK_COUNT_ADJUSTMENTS_KEY = "homestead.livestock.count-adjustments.v1";
export const LIVESTOCK_HEALTH_KEY = "homestead.livestock.health.v1";
export const LIVESTOCK_BREEDING_KEY = "homestead.livestock.breeding.v1";
export const LIVESTOCK_INCUBATION_KEY = "homestead.livestock.incubation.v1";
export const LIVESTOCK_OFFSPRING_KEY = "homestead.livestock.offspring.v1";
export const LIVESTOCK_PRODUCTION_KEY = "homestead.livestock.production.v1";
export const LIVESTOCK_PRODUCTION_CORRECTIONS_KEY = "homestead.livestock.production-corrections.v1";
export const LIVESTOCK_MOVEMENTS_KEY = "homestead.livestock.movements.v1";

const supported = new Set([
  LIVESTOCK_ANIMALS_KEY,
  LIVESTOCK_HISTORY_KEY,
  LIVESTOCK_GROUPS_KEY,
  LIVESTOCK_COUNT_ADJUSTMENTS_KEY,
  LIVESTOCK_HEALTH_KEY,
  LIVESTOCK_BREEDING_KEY,
  LIVESTOCK_INCUBATION_KEY,
  LIVESTOCK_OFFSPRING_KEY,
  LIVESTOCK_PRODUCTION_KEY,
  LIVESTOCK_PRODUCTION_CORRECTIONS_KEY,
  LIVESTOCK_MOVEMENTS_KEY,
]);
const recordType = (key: string) => ({
  [LIVESTOCK_ANIMALS_KEY]: "animal",
  [LIVESTOCK_HISTORY_KEY]: "animal-history",
  [LIVESTOCK_GROUPS_KEY]: "animal-group",
  [LIVESTOCK_COUNT_ADJUSTMENTS_KEY]: "livestock-count-adjustment",
  [LIVESTOCK_HEALTH_KEY]: "livestock-health-record",
  [LIVESTOCK_BREEDING_KEY]: "livestock-breeding-record",
  [LIVESTOCK_INCUBATION_KEY]: "livestock-incubation-batch",
  [LIVESTOCK_OFFSPRING_KEY]: "livestock-offspring-generation",
  [LIVESTOCK_PRODUCTION_KEY]: "livestock-production-entry",
  [LIVESTOCK_PRODUCTION_CORRECTIONS_KEY]: "livestock-production-correction",
  [LIVESTOCK_MOVEMENTS_KEY]: "livestock-movement",
})[key] ?? "livestock-record";

export const livestockStorage: Pick<Storage, "getItem" | "setItem"> = {
  getItem(key) {
    if (supported.has(key)) {
      const authoritative = productionDataPlatform.readSourceCollection<object>("livestock", key);
      if (authoritative) return JSON.stringify(authoritative);
    }
    return globalThis.localStorage.getItem(key);
  },
  setItem(key, value) {
    if (supported.has(key)) {
      let records: unknown;
      try {
        records = JSON.parse(value);
      } catch {
        // Domain validation retains responsibility for malformed compatibility data.
      }
      // An authority failure must reach the caller; writing a browser copy would
      // falsely report success and create a competing record set on next startup.
      if (Array.isArray(records) && productionDataPlatform.writeSourceCollection("livestock", key, recordType(key), records)) {
        window.dispatchEvent(new Event("hearthland-livestock-change"));
        return;
      }
    }
    globalThis.localStorage.setItem(key, value);
    if (supported.has(key)) window.dispatchEvent(new Event("hearthland-livestock-change"));
  },
};
