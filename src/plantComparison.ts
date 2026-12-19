import type { GardenPlacement } from "./gardenRecords";

export type SupplierComparison = {
  key: string; cropId: string; plantName: string; variety: string; supplierId: string; supplierName: string;
  year: string; areaId: string; material: string; lot: string; product: string; trials: number; measuredTrials: number;
  harvestKg: number | null; harvestCount: number | null; kgPerPlant: number | null;
  germinated: number; tested: number; issueTrials: number; issueCount: number;
};

export function comparePlantSuppliers(placements: GardenPlacement[]): SupplierComparison[] {
  const rows = new Map<string, SupplierComparison & { weighedPlants: number }>();
  for (const planting of placements) {
    const history = planting.sourceHistory ?? [];
    // A revision is an immutable evidence cohort: later source corrections do not
    // silently relabel earlier harvests. Distinct revisions are shown separately.
    for (const source of history) {
      const results = (planting.results ?? []).filter((r) => !r.voidedAt && r.sourceRevisionId === source.id);
      if (!results.length && source.id !== history.at(-1)?.id) continue;
      const year = source.plantingDate?.slice(0, 4) ?? "Undated";
      const variety = source.variety || "Unspecified variety";
      const key = JSON.stringify([planting.cropId, variety.toLocaleLowerCase(), source.supplierId, year, source.growingAreaId, source.sourceKind, source.revision, source.lot, source.product]);
      const row = rows.get(key) ?? { key, cropId: planting.cropId, plantName: source.plantName, variety, supplierId: source.supplierId, supplierName: source.supplierName, year, areaId: source.growingAreaId, material: `${source.sourceKind} · source v${source.revision}`, lot: source.lot, product: source.product, trials: 0, measuredTrials: 0, harvestKg: null, harvestCount: null, kgPerPlant: null, germinated: 0, tested: 0, issueTrials: 0, issueCount: 0, weighedPlants: 0 };
      row.trials++;
      const harvests = results.filter((r) => r.kind === "harvest");
      if (harvests.length) row.measuredTrials++;
      const weights = harvests.filter((r) => r.unit !== "count");
      if (weights.length) {
        row.harvestKg = (row.harvestKg ?? 0) + weights.reduce((sum, r) => sum + (r.amount ?? 0) * (r.unit === "lb" ? 0.45359237 : 1), 0);
        row.weighedPlants += source.plantedQuantity;
      }
      const counts = harvests.filter((r) => r.unit === "count");
      if (counts.length) row.harvestCount = (row.harvestCount ?? 0) + counts.reduce((sum, r) => sum + (r.amount ?? 0), 0);
      for (const result of results.filter((r) => r.kind === "germination")) { row.germinated += result.amount ?? 0; row.tested += result.attempted ?? 0; }
      const issues = results.filter((r) => r.kind === "issue");
      row.issueCount += issues.length;
      if (issues.length) row.issueTrials++;
      row.kgPerPlant = row.weighedPlants ? (row.harvestKg ?? 0) / row.weighedPlants : null;
      rows.set(key, row);
    }
  }
  return [...rows.values()].sort((a, b) => a.plantName.localeCompare(b.plantName) || b.year.localeCompare(a.year) || a.supplierName.localeCompare(b.supplierName));
}
