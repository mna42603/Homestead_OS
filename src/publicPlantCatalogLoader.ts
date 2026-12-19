import type { PublicPlant } from "./publicPlantData";
let growing: Promise<PublicPlant[]> | undefined;
let taxonomy: Promise<PublicPlant[]> | undefined;
export function loadPublicPlants(kind: "growing" | "taxonomy") {
  if (kind === "growing") return growing ??= import("../config/agriculture/public-plant-catalog.json?raw").then((file) => JSON.parse(file.default) as PublicPlant[]).catch((error) => { growing = undefined; throw error; });
  return taxonomy ??= import("../config/agriculture/usda-plant-taxonomy.json?raw").then((file) => (JSON.parse(file.default) as Array<[string, string, string, string, string, string[]]>).map(([id, symbol, name, scientificName, family, aliases]) => ({ id: `reference-plant:${id}`, sourceId: "usda", sourceRecordId: symbol, name, scientificName, family, aliases, category: "taxonomy", germinationDays: null, maturityDays: null, maturityBasis: "unknown" as const, plantingAnchor: null, plantingOffsetWeeks: null, sourceReferences: ["USDA, NRCS. 2026. The PLANTS Database. National Plant Data Team, Greensboro, NC USA. Accessed September 9, 2026."], sourceUrl: `https://plants.sc.egov.usda.gov/plant-profile/${encodeURIComponent(symbol)}` }))).catch((error) => { taxonomy = undefined; throw error; });
}
