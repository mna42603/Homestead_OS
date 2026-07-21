import { productionDataPlatform } from "./dataPlatformRuntime";

export const LIVESTOCK_ANIMALS_KEY = "homestead.livestock.animals.full";
export const LIVESTOCK_HISTORY_KEY = "homestead.livestock.history.v1";

const supported = new Set([LIVESTOCK_ANIMALS_KEY, LIVESTOCK_HISTORY_KEY]);
const recordType = (key: string) => key === LIVESTOCK_ANIMALS_KEY ? "animal" : "animal-history";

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
      try {
        const records = JSON.parse(value) as object[];
        if (Array.isArray(records) && productionDataPlatform.writeSourceCollection("livestock", key, recordType(key), records)) {
          window.dispatchEvent(new Event("hearthland-livestock-change"));
          return;
        }
      } catch {
        // Domain validation retains responsibility for malformed compatibility data.
      }
    }
    globalThis.localStorage.setItem(key, value);
  },
};
