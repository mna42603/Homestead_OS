import { gardenCatalog } from "./gardenCatalog";
import type { RotationRelationship } from "./gardenKnowledgeDomain";

export function assessCompanionRelationship(sourcePlantId: string, targetPlantId: string) {
  const relationship = gardenCatalog.companions.find(item => item.source_plant_id === sourcePlantId && item.target_plant_id === targetPlantId);
  if (!relationship) return { effect: "unknown" as const, compatible: false, explanation: "No curated directional relationship is available. Unknown is not treated as compatible.", evidenceGrade: null, mechanisms: [], conditions: [] };
  const compatible = relationship.effect === "beneficial" && !["D", "E"].includes(relationship.evidence_grade) && relationship.sources.length > 0;
  return {
    effect: relationship.effect,
    compatible,
    explanation: compatible ? "A sourced directional benefit is available for the stated conditions." : relationship.warning || "Evidence is insufficient for a compatibility claim.",
    evidenceGrade: relationship.evidence_grade,
    mechanisms: relationship.mechanisms,
    conditions: relationship.conditions,
  };
}

export function assessRotation(input: {
  history: Array<{ plantId: string; year: number }>;
  nextPlantId: string;
  nextYear: number;
  relationships?: RotationRelationship[];
}) {
  const next = gardenCatalog.plantById.get(input.nextPlantId);
  if (!next) throw new Error("Unknown next crop.");
  const warnings: string[] = [];
  const reasons: string[] = [];
  for (const prior of input.history) {
    const plant = gardenCatalog.plantById.get(prior.plantId);
    if (!plant) continue;
    const gap = input.nextYear - prior.year;
    if (plant.taxon.family && plant.taxon.family === next.taxon.family && gap < 3) warnings.push(`${plant.taxon.family} was grown ${gap} year(s) ago; review shared soilborne disease and pest pressure.`);
    const rule = input.relationships?.find(item => item.predecessorPlantId === prior.plantId && item.successorPlantId === input.nextPlantId);
    if (rule && gap < rule.minimumYears) warnings.push(`The sourced rotation interval is ${rule.minimumYears} years; only ${gap} are available.`);
    if (rule?.sharedThreatIds.length) warnings.push(`Shared host risks: ${rule.sharedThreatIds.join(", ")}.`);
    if (rule) reasons.push(`${rule.nutrientEffect}; residue: ${rule.residueRisk}; allelopathy: ${rule.allelopathyRisk}.`);
  }
  if (!input.history.length) reasons.push("No crop history is available for this growing area.");
  return { suitable: warnings.length === 0, warnings: [...new Set(warnings)], reasons };
}
