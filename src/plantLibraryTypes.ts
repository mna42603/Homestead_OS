export type CustomPlantValues = {
  reference?: { sourceId: string; recordId: string; version: string; license: string; url: string; referenceId: string; category?: string };
  name: string; scientificName: string; lifecycle: "annual" | "perennial" | "unknown";
  variety: string; growingNotes: string;
};
export type CustomPlant = CustomPlantValues & {
  id: string; homesteadId: string; revision: number; createdAt: string; updatedAt: string;
  history: Array<CustomPlantValues & { revision: number; at: string }>;
};
export type PlantingSourceInput = {
  supplierId: string; supplierName: string; sourceKind: "seed" | "transplant" | "bare-root" | "cutting" | "saved-seed" | "other";
  lot: string; product: string; acquiredOn: string; variety: string; notes: string; reason: string;
};
export type PlantingSourceRevision = PlantingSourceInput & {
  id: string; revision: number; recordedAt: string; plantName: string; plantVersion: string;
  plantedQuantity: number; growingAreaId: string; plantingDate: string | null;
};
export type PlantingResultInput = {
  date: string; kind: "harvest" | "germination" | "issue"; amount: number | null;
  unit: "kg" | "lb" | "count"; attempted: number | null; notes: string;
};
export type PlantingResult = PlantingResultInput & {
  id: string; recordedAt: string; sourceRevisionId: string; voidedAt?: string; voidReason?: string;
};
