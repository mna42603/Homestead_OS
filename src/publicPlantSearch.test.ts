import { expect, it } from "vitest";
import type { PublicPlant } from "./publicPlantData";
import { indexPublicPlants, searchPublicPlants } from "./publicPlantSearch";

const plant = (i: number): PublicPlant => ({ id: `plant:${i}`, sourceId: "fixture", sourceRecordId: String(i), name: `Lettuce ${i}`, scientificName: "Lactuca sativa", category: "vegetable", aliases: ["Salad greens"], germinationDays: [3, 7], maturityDays: [30, 60], maturityBasis: "seed", plantingAnchor: "last_frost", plantingOffsetWeeks: [-2, 0], sourceReferences: [] });
const all = { query: "", category: "", sourceId: "", coverage: "", page: 0 };

it("returns bounded pages with the same names, synonym matches and timing filters", async () => {
  const rows = Array.from({ length: 60 }, (_, i) => plant(i));
  rows[59].maturityBasis = "unknown";
  const index = await indexPublicPlants(rows);
  const result = await searchPublicPlants(index, { ...all, query: "SALAD sativa", coverage: "maturity", page: 1 });
  expect(result?.total).toBe(59);
  expect(result?.rows.map(row => row.id)).toEqual(rows.slice(24, 48).map(row => row.id));
  expect(result?.categories).toEqual(["vegetable"]);
  expect((await searchPublicPlants(index, { ...all, query: "not present" }))?.rows).toEqual([]);
  expect((await searchPublicPlants(index, { ...all, page: 100 }))?.page).toBe(2);
});

it("abandons an obsolete search between batches without publishing partial results", async () => {
  const index = await indexPublicPlants(Array.from({ length: 5000 }, (_, i) => plant(i)));
  let cancelled = false, yields = 0;
  const result = await searchPublicPlants(index, all, () => cancelled, async () => { yields++; cancelled = true; });
  expect(result).toBeNull();
  expect(yields).toBe(1);
});
