import { z } from "zod";
import plantsRaw from "../config/garden/data/plants.seed.json";
import coverCropsRaw from "../config/garden/data/cover_crops.seed.json";
import threatsRaw from "../config/garden/data/threats.seed.json";
import mitigationsRaw from "../config/garden/data/mitigations.seed.json";
import companionsRaw from "../config/garden/data/companion_relationships.seed.json";
import evidenceRaw from "../config/garden/data/evidence_grades.json";
import manifestRaw from "../config/garden/sources/source_manifest.json";
import type { DateRange, SourceCitation } from "./gardenDomain";

const sourceRef = z.object({ source_id: z.string().min(1), evidence_grade: z.string().min(1) });
const range = z.object({ min: z.number().nonnegative(), max: z.number().nonnegative() }).refine(value => value.max >= value.min);
const plantSchema = z.object({
  id: z.string().min(1),
  taxon: z.object({ scientific_name: z.string().min(1), family: z.string().nullish() }),
  common_names: z.array(z.object({ name: z.string().min(1), language: z.string().min(1) })).min(1),
  uses: z.array(z.string()),
  life_cycle: z.string(),
  propagation_methods: z.array(z.string()),
  garden_ready: z.boolean(),
  timing: z.object({
    germination_days: range.optional(),
    seedling_growth_days: range.optional(),
    hardening_days: range.optional(),
    maturity_basis: z.string().optional(),
    days_to_maturity: z.number().nullable().optional(),
  }).optional(),
  tolerances: z.object({ frost: z.string().optional(), season: z.string().optional() }).optional(),
  sources: z.array(sourceRef),
  data_status: z.string(),
});
const coverCropSchema = z.object({
  id: z.string().min(1),
  taxon_scientific_name: z.string().min(1),
  common_name: z.string().min(1),
  functional_groups: z.array(z.string()),
  goals: z.array(z.string()),
  winter_behavior: z.string(),
  termination_methods: z.array(z.string()),
  risks: z.array(z.string()),
  sources: z.array(sourceRef),
  needs_regional_review: z.boolean(),
});
const threatSchema = z.object({
  id: z.string().min(1),
  class: z.string().min(1),
  common_name: z.string().min(1),
  identity_status: z.string().min(1),
  symptoms: z.array(z.string()),
  signs: z.array(z.string()).optional(),
  diagnosis_notes: z.array(z.string()).optional(),
  sources: z.array(sourceRef),
  seed_only: z.boolean(),
}).passthrough();
const mitigationSchema = z.object({
  id: z.string().min(1),
  strategy_type: z.string(),
  name: z.string(),
  targets: z.array(z.string()),
  production_profiles: z.array(z.string()),
  warnings: z.array(z.string()).optional(),
  requires_exact_product_label: z.boolean(),
  required_checks: z.array(z.string()).optional(),
  sources: z.array(sourceRef),
});
const companionSchema = z.object({
  id: z.string(),
  source_plant_id: z.string(),
  target_plant_id: z.string(),
  direction: z.string(),
  effect: z.enum(["beneficial", "harmful", "mixed", "neutral", "unknown", "insufficient_evidence"]),
  mechanisms: z.array(z.string()),
  conditions: z.array(z.string()),
  evidence_grade: z.string(),
  sources: z.array(sourceRef),
  status: z.string(),
  warning: z.string(),
});
const sourceSchema = z.object({
  source_id: z.string().min(1),
  name: z.string().min(1),
  provider: z.string().min(1),
  source_type: z.string().min(1),
  purpose: z.array(z.string()),
  access_url: z.string().nullable(),
  version_policy: z.string(),
  license: z.string(),
  attribution: z.string(),
  redistribution_status: z.string(),
  notes: z.string().optional(),
}).passthrough();

export type PlantCatalogRecord = z.infer<typeof plantSchema>;
export type CoverCropRecord = z.infer<typeof coverCropSchema>;
export type ThreatRecord = z.infer<typeof threatSchema>;
export type MitigationRecord = z.infer<typeof mitigationSchema>;
export type CompanionRelationship = z.infer<typeof companionSchema>;
export type GardenSource = z.infer<typeof sourceSchema>;

function parseCollection<T>(label: string, value: unknown, schema: z.ZodType<T>): T[] {
  const parsed = z.object({ version: z.string(), records: z.array(schema) }).safeParse(value);
  if (!parsed.success) throw new Error(`Invalid ${label} seed data: ${z.prettifyError(parsed.error)}`);
  const ids = new Set<string>();
  for (const item of parsed.data.records as Array<T & { id: string }>) {
    if (ids.has(item.id)) throw new Error(`Duplicate ${label} ID: ${item.id}`);
    ids.add(item.id);
  }
  return parsed.data.records;
}

const plants = parseCollection("plant", plantsRaw, plantSchema);
const coverCrops = parseCollection("cover crop", coverCropsRaw, coverCropSchema);
const threats = parseCollection("threat", threatsRaw, threatSchema);
const mitigations = parseCollection("mitigation", mitigationsRaw, mitigationSchema);
const companions = parseCollection("companion relationship", companionsRaw, companionSchema);
const sources = z.object({ manifest_version: z.string(), prepared_on: z.string(), sources: z.array(sourceSchema) }).parse(manifestRaw).sources;
const evidence = z.object({ version: z.string(), grades: z.array(z.object({ code: z.string(), label: z.string(), description: z.string() })) }).parse(evidenceRaw).grades;

const sourceById = new Map(sources.map(source => [source.source_id, source]));
function requireSourceReferences(records: Array<{ sources: Array<{ source_id: string }> }>, label: string) {
  for (const record of records) for (const ref of record.sources) if (!sourceById.has(ref.source_id)) throw new Error(`Unknown source ${ref.source_id} in ${label}`);
}
requireSourceReferences(plants, "plants");
requireSourceReferences(coverCrops, "cover crops");
requireSourceReferences(threats, "threats");
requireSourceReferences(mitigations, "mitigations");

export const gardenCatalog = Object.freeze({
  release: "garden-seed-0.1.0",
  plants: Object.freeze(plants),
  coverCrops: Object.freeze(coverCrops),
  threats: Object.freeze(threats),
  mitigations: Object.freeze(mitigations),
  companions: Object.freeze(companions),
  sources: Object.freeze(sources),
  evidence: Object.freeze(evidence),
  plantById: new Map(plants.map(item => [item.id, item])),
  coverCropById: new Map(coverCrops.map(item => [item.id, item])),
  threatById: new Map(threats.map(item => [item.id, item])),
  mitigationById: new Map(mitigations.map(item => [item.id, item])),
  sourceById,
});

export function plantName(plant: PlantCatalogRecord) {
  return plant.common_names.find(name => name.language === "en")?.name ?? plant.taxon.scientific_name;
}

export function timingRange(plant: PlantCatalogRecord, field: "germination_days" | "seedling_growth_days" | "hardening_days"): DateRange | null {
  const value = plant.timing?.[field];
  return value ? { min: value.min, max: value.max } : null;
}

export function citationsFor(record: { sources: Array<{ source_id: string; evidence_grade: string }> }, geography = "Farm-specific calculation") {
  return record.sources.map((ref): SourceCitation => {
    const source = sourceById.get(ref.source_id);
    return {
      sourceId: ref.source_id,
      evidenceGrade: ref.evidence_grade,
      title: source?.name ?? ref.source_id,
      version: source?.version_policy ?? "Supplied seed release",
      geography,
    };
  });
}

export function findPlantByCommonName(value: string) {
  const matches = plants.filter(plant => plant.common_names.some(name => name.name.toLowerCase() === value.trim().toLowerCase()));
  return matches.length === 1 ? { status: "resolved" as const, plant: matches[0] } : matches.length > 1 ? { status: "ambiguous" as const, matches } : { status: "missing" as const, matches: [] };
}

export function canRedistributeSource(sourceId: string) {
  const source = sourceById.get(sourceId);
  if (!source) return false;
  return !["requires_legal_review", "requires_terms_review"].includes(source.redistribution_status);
}

export function attributionBundle(sourceIds: string[]) {
  return [...new Set(sourceIds)].map(id => sourceById.get(id)).filter((source): source is GardenSource => Boolean(source)).map(source => ({
    sourceId: source.source_id,
    attribution: source.attribution,
    license: source.license,
    redistributionStatus: source.redistribution_status,
    accessUrl: source.access_url,
  }));
}
