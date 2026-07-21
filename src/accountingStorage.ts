import { productionDataPlatform } from "./dataPlatformRuntime";

export const ACCOUNTING_PACKAGE_HISTORY_KEY = "hearthland.accounting-packages.v1";

export const accountingStorage: Pick<Storage, "getItem" | "setItem"> = {
  getItem(key) {
    if (key === ACCOUNTING_PACKAGE_HISTORY_KEY) {
      const authoritative = productionDataPlatform.readSourceCollection<object>("accounting", key);
      if (authoritative) return JSON.stringify(authoritative);
    }
    return globalThis.localStorage.getItem(key);
  },
  setItem(key, value) {
    if (key === ACCOUNTING_PACKAGE_HISTORY_KEY) {
      try {
        const records = JSON.parse(value) as object[];
        if (Array.isArray(records) && productionDataPlatform.writeSourceCollection("accounting", key, "accounting-package", records)) return;
      } catch {
        // Export validation owns malformed compatibility data.
      }
    }
    globalThis.localStorage.setItem(key, value);
  },
};
