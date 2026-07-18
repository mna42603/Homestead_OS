import { attributionBundle, canRedistributeSource, gardenCatalog } from "./gardenCatalog";
import type { CatalogConflict, CatalogRelease, FieldAssertion, ImportBatch, NormalizedCatalogRecord } from "./gardenKnowledgeDomain";

export type StagedGardenImport = {
  batch: ImportBatch;
  records: NormalizedCatalogRecord[];
  assertions: FieldAssertion[];
  conflicts: CatalogConflict[];
  skippedRecordIds: string[];
};

const keyFor = (sourceId: string, sourceVersion: string, sourceRecordId: string) => [sourceId, sourceVersion, sourceRecordId].join(":");

export function stageGardenImport(input: {
  sourceId: string;
  sourceVersion: string;
  checksum: string;
  records: Array<{ sourceRecordId: string; entityId: string; entityType: string; fields: Record<string, unknown>; geography?: string; evidenceGrade?: string }>;
  priorAssertions?: FieldAssertion[];
}): StagedGardenImport {
  if (!gardenCatalog.sourceById.has(input.sourceId)) throw new Error(`Unknown Garden source: ${input.sourceId}`);
  const prior = input.priorAssertions ?? [];
  const seenImports = new Set(prior.map(assertion => keyFor(assertion.sourceId, assertion.sourceVersion, assertion.sourceRecordId)));
  const now = new Date().toISOString();
  const batchId = `garden-import:${input.sourceId}:${input.sourceVersion}:${input.checksum.slice(0, 12)}`;
  const batch: ImportBatch = { id: batchId, sourceId: input.sourceId, sourceVersion: input.sourceVersion, checksum: input.checksum, startedAt: now, completedAt: now, status: "validated" };
  const records: NormalizedCatalogRecord[] = [];
  const assertions: FieldAssertion[] = [];
  const conflicts: CatalogConflict[] = [];
  const skippedRecordIds: string[] = [];

  for (const record of input.records) {
    const importKey = keyFor(input.sourceId, input.sourceVersion, record.sourceRecordId);
    if (seenImports.has(importKey)) { skippedRecordIds.push(record.sourceRecordId); continue; }
    records.push({ id: `${batchId}:${record.sourceRecordId}`, batchId, sourceRecordId: record.sourceRecordId, entityType: record.entityType, value: record.fields, validationWarnings: [] });
    for (const [fieldPath, value] of Object.entries(record.fields)) {
      const assertion: FieldAssertion = {
        id: `${batchId}:${record.sourceRecordId}:${fieldPath}`, entityId: record.entityId, fieldPath,
        assertedValue: value, originalValue: value, normalizedValue: value, unit: null,
        sourceId: input.sourceId, sourceRecordId: record.sourceRecordId, sourceVersion: input.sourceVersion,
        geography: record.geography ?? "unspecified", evidenceGrade: record.evidenceGrade ?? "E",
        confidence: record.evidenceGrade === "A" ? 1 : record.evidenceGrade === "B" ? .8 : .5,
        status: "imported", reviewState: "unreviewed", supersedesId: null,
      };
      const disagreeing = prior.filter(item => item.entityId === record.entityId && item.fieldPath === fieldPath && JSON.stringify(item.normalizedValue) !== JSON.stringify(value) && item.reviewState !== "superseded");
      assertions.push(assertion);
      if (disagreeing.length) conflicts.push({ id: `conflict:${assertion.id}`, entityId: record.entityId, fieldPath, assertionIds: [...disagreeing.map(item => item.id), assertion.id], selectedAssertionId: null, reason: "Sources assert different operational values; curator review is required.", resolvedAt: null });
    }
  }
  return { batch, records, assertions, conflicts, skippedRecordIds };
}

export function publishGardenRelease(input: { version: string; staged: StagedGardenImport[]; previousReleaseId?: string | null; allowInternalOnly?: boolean }): CatalogRelease {
  const sourceIds = [...new Set(input.staged.map(item => item.batch.sourceId))];
  const blocked = sourceIds.filter(sourceId => !canRedistributeSource(sourceId) && !(input.allowInternalOnly && sourceId === "homestead_internal_garden_spec"));
  if (blocked.length) throw new Error(`Catalog publish blocked by unresolved redistribution rights: ${blocked.join(", ")}`);
  const unresolved = input.staged.flatMap(item => item.conflicts).filter(conflict => !conflict.selectedAssertionId);
  if (unresolved.length) throw new Error(`Catalog publish blocked by ${unresolved.length} unresolved field conflict(s).`);
  return {
    id: `garden-release:${input.version}`, version: input.version, publishedAt: new Date().toISOString(),
    sourceVersions: Object.fromEntries(input.staged.map(item => [item.batch.sourceId, item.batch.sourceVersion])),
    assertionIds: input.staged.flatMap(item => item.assertions.map(assertion => assertion.id)),
    attributionBundle: attributionBundle(sourceIds).map(item => ({ sourceId: item.sourceId, attribution: item.attribution, license: item.license })),
    previousReleaseId: input.previousReleaseId ?? null, status: "active",
  };
}

export function resolveCatalogConflict(conflict: CatalogConflict, selectedAssertionId: string, reason: string) {
  if (!conflict.assertionIds.includes(selectedAssertionId)) throw new Error("The selected assertion is not part of this conflict.");
  return { ...conflict, selectedAssertionId, reason, resolvedAt: new Date().toISOString() };
}

export function rollbackGardenRelease(active: CatalogRelease, previous: CatalogRelease) {
  if (active.previousReleaseId !== previous.id) throw new Error("The selected rollback release is not the active release's predecessor.");
  return { rolledBack: { ...active, status: "rolled_back" as const }, active: { ...previous, status: "active" as const } };
}
