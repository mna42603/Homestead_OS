import { addDateOnlyDays, type DateWindow } from "./gardenTiming";
import manifest from "../config/agriculture/public-plant-sources.json";
import { activeFarmContextId } from "./contextModel";
import { loadGardenRecords, saveCustomPlant } from "./gardenRecords";

export type PublicPlant = {
  id: string; sourceId: string; sourceRecordId: string; name: string; scientificName: string; category: string;
  germinationDays: [number, number] | null; maturityDays: [number, number] | null; maturityBasis: "seed" | "transplant" | "unknown";
  plantingAnchor: string | null; plantingOffsetWeeks: [number, number] | null; sourceReferences: string[];
  germinationTemperatureF?: [number, number] | null; plantingNote?: string; growingNotes?: string;
  season?: string; propagation?: string; sun?: string; water?: string; frostTolerance?: string;
  spacingIn?: [number, number] | null; sourceUrl?: string; aliases?: string[]; family?: string;
  heightIn?: [number, number] | null; spreadIn?: [number, number] | null; hardinessZones?: [number, number] | null;
  heightCm?: [number, number] | null; spreadCm?: [number, number] | null; rowSpacingCm?: [number, number] | null;
  heightText?: string; spacingText?: string; soilPh?: [number, number] | null;
  hardeningDays?: [number, number] | null; seedStartLeadWeeks?: [number, number] | null; pollination?: string; subcategory?: string;
};
export const publicPlantManifest = manifest;
export const publicPlantSources: Record<string, { name: string; url: string; version: string; license: string; licenseUrl: string; status: string; count: number; germinationCount: number; maturityCount: number; frostOffsetCount: number }> = manifest.sources;
let growing: Promise<PublicPlant[]> | undefined;
let taxonomy: Promise<PublicPlant[]> | undefined;
export function loadPublicPlants(kind: "growing" | "taxonomy") {
  if (kind === "growing") return growing ??= import("../config/agriculture/public-plant-catalog.json?raw").then((file) => JSON.parse(file.default) as PublicPlant[]).catch((error) => { growing = undefined; throw error; });
  return taxonomy ??= import("../config/agriculture/usda-plant-taxonomy.json?raw").then((file) => (JSON.parse(file.default) as Array<[string, string, string, string, string, string[]]>).map(([id, symbol, name, scientificName, family, aliases]) => ({ id: `reference-plant:${id}`, sourceId: "usda", sourceRecordId: symbol, name, scientificName, family, aliases, category: "taxonomy", germinationDays: null, maturityDays: null, maturityBasis: "unknown" as const, plantingAnchor: null, plantingOffsetWeeks: null, sourceReferences: ["USDA, NRCS. 2026. The PLANTS Database. National Plant Data Team, Greensboro, NC USA. Accessed September 9, 2026."], sourceUrl: `https://plants.sc.egov.usda.gov/plant-profile/${encodeURIComponent(symbol)}` }))).catch((error) => { taxonomy = undefined; throw error; });
}
const validDate = (date: string) => /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(`${date}T12:00:00Z`)) && new Date(`${date}T12:00:00Z`).toISOString().slice(0, 10) === date;
const validRange = (range: [number, number] | null | undefined, allowNegative = false): range is [number, number] => Boolean(range && range.length === 2 && range.every(Number.isFinite) && range[0] <= range[1] && (allowNegative || range[0] >= 0));
function after(date: string, range: [number, number] | null): DateWindow | null {
  return validDate(date) && validRange(range) ? { start: addDateOnlyDays(date, range[0]), end: addDateOnlyDays(date, range[1]) } : null;
}
export function publicPlantTiming(plant: PublicPlant, input: { lastFrost: string; firstFrost: string; sowingDate: string; transplantDate: string }) {
  const frost = plant.plantingAnchor === "last_frost" ? input.lastFrost : plant.plantingAnchor === "first_frost" ? input.firstFrost : "";
  const offsets = plant.plantingOffsetWeeks;
  const planting: DateWindow | null = validDate(frost) && validRange(offsets, true) && offsets.every((n) => Math.abs(n) < 520) ? { start: addDateOnlyDays(frost, offsets[0] * 7), end: addDateOnlyDays(frost, offsets[1] * 7) } : null;
  const maturityAnchor = plant.maturityBasis === "seed" ? input.sowingDate : plant.maturityBasis === "transplant" ? input.transplantDate : "";
  const maturity = after(maturityAnchor, plant.maturityDays);
  return {
    planting, germination: after(input.sowingDate, plant.germinationDays), maturity,
    plantingAction: plant.propagation === "indoor-start" ? "Start seeds indoors" : plant.propagation === "direct" ? "Direct sow" : "Planting window",
    missingPlanting: !["last_frost", "first_frost"].includes(plant.plantingAnchor ?? "") ? "No explicit frost offset. Follow the source's seasonal or soil-condition guidance." : !validDate(frost) ? "Enter the corresponding local frost date." : !planting ? "The source does not provide a usable week-offset range." : "",
    missingMaturity: plant.maturityBasis === "unknown" ? "The source does not specify whether maturity starts at sowing or transplanting." : !plant.maturityDays ? "No maturity range supplied." : !validDate(maturityAnchor) ? `Enter a ${plant.maturityBasis === "seed" ? "sowing" : "transplanting"} date to estimate maturity.` : "",
    extendsPastFrost: Boolean(maturity && validDate(input.firstFrost) && maturity.end > input.firstFrost && plant.frostTolerance === "tender"),
  };
}

export function usePublicPlant(plant: PublicPlant) {
  const source = publicPlantSources[plant.sourceId];
  if (!source) throw new Error("Reference source is not registered.");
  const prior = loadGardenRecords().customPlants?.find((p) => p.homesteadId === activeFarmContextId() && p.reference?.sourceId === plant.sourceId && p.reference.recordId === plant.sourceRecordId);
  if (prior) return prior;
  const germination = plant.germinationDays?.join("–") ?? "Unknown";
  const maturity = plant.maturityDays?.join("–") ?? "Unknown";
  return saveCustomPlant({ name: plant.name.slice(0, 120), scientificName: plant.scientificName, variety: plant.sourceId === "varieties" ? plant.name : "", lifecycle: plant.season === "perennial" ? "perennial" : "unknown", growingNotes: [`Imported reference: ${source.name} (${source.version}). ${source.status}`, `Germination: ${germination} days. Maturity: ${maturity} days from ${plant.maturityBasis}.`, plant.plantingNote, plant.growingNotes].filter(Boolean).join("\n\n").slice(0, 4000), reference: { sourceId: plant.sourceId, recordId: plant.sourceRecordId, version: source.version, license: source.license, url: plant.sourceUrl || source.url, referenceId: plant.id, category: plant.category } });
}
