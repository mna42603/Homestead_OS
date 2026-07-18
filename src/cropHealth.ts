import { citationsFor, gardenCatalog, type MitigationRecord, type ThreatRecord } from "./gardenCatalog";
import type { CropDiagnosis, CropHealthObservation, TreatmentPlan } from "./gardenDomain";
import { saveCropDiagnosis, saveCropHealthObservation, saveTreatmentPlan } from "./gardenStorage";
import { synchronizeSourceRoutine } from "./sourceSynchronization";

const words = (values: string[]) => values.map(value => value.toLowerCase().replaceAll("_", " "));
const matches = (haystack: string[], needles: string[]) => {
  const searchable = words(haystack).join(" ");
  return words(needles).filter(needle => searchable.includes(needle) || searchable.split(" ").some(word => needle.includes(word)));
};

export type DiagnosisCandidate = {
  threat: ThreatRecord;
  score: number;
  supportingEvidence: string[];
  contradictingEvidence: string[];
  nextChecks: string[];
  citations: ReturnType<typeof citationsFor>;
};

export function differentialDiagnosis(observation: CropHealthObservation): DiagnosisCandidate[] {
  return gardenCatalog.threats.map(threat => {
    const supportingEvidence = matches(observation.symptoms, threat.symptoms);
    const signMatches = matches(observation.signs, threat.signs ?? []);
    const score = Math.min(95, supportingEvidence.length * 25 + signMatches.length * 30);
    const contradictingEvidence = score === 0 ? ["No recorded symptom or sign directly matches this representative record."] : [];
    const nextChecks = threat.diagnosis_notes?.length ? [...threat.diagnosis_notes] : ["Inspect affected and unaffected plants and preserve clear photos.", "Confirm recent weather, irrigation, soil, and treatment history."];
    return { threat, score, supportingEvidence: [...supportingEvidence, ...signMatches], contradictingEvidence, nextChecks, citations: citationsFor(threat) };
  }).filter(candidate => candidate.score > 0).sort((a, b) => b.score - a.score || a.threat.common_name.localeCompare(b.threat.common_name));
}

export function createObservation(input: Omit<CropHealthObservation, "id">) {
  return saveCropHealthObservation({ ...input, id: crypto.randomUUID() });
}

export function recordDiagnosis(observation: CropHealthObservation, candidate: DiagnosisCandidate, state: CropDiagnosis["state"]) {
  return saveCropDiagnosis({
    id: crypto.randomUUID(),
    observationId: observation.id,
    threatId: candidate.threat.id,
    state,
    confidence: candidate.score,
    supportingEvidence: candidate.supportingEvidence,
    contradictingEvidence: candidate.contradictingEvidence,
    nextChecks: candidate.nextChecks,
    confirmedAt: ["expert", "lab_confirmed"].includes(state) ? new Date().toISOString() : null,
  });
}

export function mitigationOptions(threat: ThreatRecord, productionProfile = "all") {
  return gardenCatalog.mitigations.filter(option =>
    option.targets.includes("multiple") ||
    option.targets.includes("label_defined_only") ||
    option.targets.some(target => threat.class.includes(target.replace("_context_dependent", "").replace("diseases", "disease"))) ||
    option.production_profiles.includes("all") ||
    option.production_profiles.includes(productionProfile)
  ).filter(option => threat.class !== "abiotic" || !option.requires_exact_product_label);
}

export function validateTreatmentPlan(plan: TreatmentPlan, threat: ThreatRecord, mitigation: MitigationRecord) {
  const errors: string[] = [];
  const warnings: string[] = [];
  if (threat.class === "abiotic" && mitigation.requires_exact_product_label) errors.push("A pesticide application cannot be recommended for an abiotic disorder.");
  if (mitigation.requires_exact_product_label) {
    if (!plan.productName.trim()) errors.push("Exact product name is required.");
    if (!plan.productRegistration.trim()) errors.push("Product registration number is required.");
    if (!plan.labelVersion.trim()) errors.push("Exact label version or stamped date is required.");
    if (!plan.jurisdiction.trim()) errors.push("Jurisdiction is required.");
    if (plan.eligibility === "unknown" || plan.eligibility === "review_required") errors.push("Legal and production-profile eligibility must be resolved before acceptance.");
    if (plan.eligibility === "prohibited") errors.push("This product/use is prohibited.");
  }
  if (plan.eligibility === "allowed" && mitigation.requires_exact_product_label) warnings.push("Allowed status applies only to this product, label version, crop/site, pest, method, and jurisdiction.");
  return { valid: errors.length === 0, errors, warnings };
}

export function acceptTreatmentPlan(plan: TreatmentPlan, observation: CropHealthObservation, threat: ThreatRecord, mitigation: MitigationRecord) {
  const validation = validateTreatmentPlan(plan, threat, mitigation);
  if (!validation.valid) return { ok: false as const, validation };
  const accepted = saveTreatmentPlan({ ...plan, state: "accepted", acceptedAt: new Date().toISOString() });
  const date = new Date().toISOString().slice(0, 10);
  const prerequisites = mitigation.requires_exact_product_label
    ? ["Confirm diagnosis and threshold", "Review exact label and restrictions", "Check weather, bloom, PPE, equipment, and inventory"]
    : ["Confirm diagnosis and threshold", "Prepare the selected mitigation"];
  const results = prerequisites.map((title, index) => synchronizeSourceRoutine({
    source: "garden",
    sourceRecordId: observation.id,
    sourceRoutineId: accepted.id,
    sourceStageId: `prerequisite-${index + 1}`,
    outputType: "actionable",
    enabled: true,
    title,
    description: `${mitigation.name} for ${threat.common_name}. Observation ${observation.id}.`,
    dueDate: date,
    category: "crop-health",
    adapterVersion: "garden-ipm-1.0.0",
  }));
  results.push(synchronizeSourceRoutine({
    source: "garden",
    sourceRecordId: observation.id,
    sourceRoutineId: accepted.id,
    sourceStageId: "outcome-follow-up",
    outputType: "actionable",
    enabled: true,
    title: `Evaluate outcome: ${mitigation.name}`,
    description: "Record affected counts, severity, phytotoxicity, non-target effects, cost, labor, and whether the diagnosis changed.",
    dueDate: new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10),
    category: "crop-health",
    adapterVersion: "garden-ipm-1.0.0",
  }));
  return { ok: true as const, plan: accepted, results, validation };
}
