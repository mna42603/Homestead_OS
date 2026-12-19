import type { PublicPlant } from "./publicPlantData";

export type PlantSearch = { query: string; category: string; sourceId: string; coverage: string; page: number };
export type PlantSearchPage = { rows: PublicPlant[]; total: number; page: number; categories: string[] };
export type PlantSearchIndex = { rows: PublicPlant[]; text: string[]; categories: string[] };
const pause = () => new Promise<void>(resolve => setTimeout(resolve, 0));

export async function indexPublicPlants(rows: PublicPlant[]): Promise<PlantSearchIndex> {
  const text: string[] = [], categories = new Set<string>();
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    text.push(`${row.name} ${row.scientificName} ${row.family ?? ""} ${row.aliases?.join(" ") ?? ""} ${row.sourceRecordId}`.toLocaleLowerCase());
    categories.add(row.category);
    if (i % 512 === 511) await pause();
  }
  return { rows, text, categories: [...categories].sort() };
}

export async function searchPublicPlants(index: PlantSearchIndex, input: PlantSearch, cancelled = () => false, yieldWork = pause): Promise<PlantSearchPage | null> {
  const terms = input.query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const matches: number[] = [];
  for (let i = 0; i < index.rows.length; i++) {
    if (i % 512 === 0) { if (cancelled()) return null; await yieldWork(); }
    const row = index.rows[i];
    if (input.category && row.category !== input.category || input.sourceId && row.sourceId !== input.sourceId) continue;
    if (input.coverage === "germination" && !row.germinationDays) continue;
    if (input.coverage === "maturity" && (!row.maturityDays || row.maturityBasis === "unknown")) continue;
    if (input.coverage === "frost" && !["last_frost", "first_frost"].includes(row.plantingAnchor ?? "")) continue;
    if (terms.every(term => index.text[i].includes(term))) matches.push(i);
  }
  if (cancelled()) return null;
  const page = Math.max(0, Math.min(Math.floor(input.page) || 0, Math.max(0, Math.ceil(matches.length / 24) - 1)));
  return { rows: matches.slice(page * 24, (page + 1) * 24).map(i => index.rows[i]), total: matches.length, page, categories: index.categories };
}
