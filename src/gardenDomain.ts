export const GARDEN_CALCULATION_VERSION = "garden-schedule-1.0.0";

export type DateRange = { min: number; max: number };
export type PlantingMethod =
  | "direct_sow"
  | "indoor_seed_start_transplant"
  | "purchased_transplant"
  | "vegetative_propagation"
  | "perennial_establishment";
export type GardenEnvironment = "open" | "protected" | "unheated_greenhouse" | "heated_greenhouse" | "indoor";
export type RecommendationState = "recommended" | "accepted" | "overridden" | "archived";
export type GardenStageKind =
  | "verify_seed" | "prepare_supplies" | "start_indoors" | "start_protected"
  | "expected_germination" | "thin_or_pot_up" | "begin_hardening" | "prepare_area"
  | "direct_sow" | "transplant" | "install_protection" | "expected_emergence"
  | "recurring_care" | "harvest_start" | "harvest_end" | "final_fall_planting"
  | "terminate_cover_crop";

export type SourceCitation = {
  sourceId: string;
  evidenceGrade: string;
  title: string;
  version: string;
  geography: string;
};

export type CropPlan = {
  id: string;
  name: string;
  plantId: string;
  varietyName: string;
  growingAreaId: string;
  seedStartAreaId: string | null;
  plantingMethod: PlantingMethod;
  seasonMode: "spring" | "fall" | "tropical";
  targetDate: string;
  harvestDeadline: string;
  daysToMaturity: number | null;
  maturityBasis: "sow" | "transplant";
  germinationDays: DateRange | null;
  seedlingGrowthDays: DateRange | null;
  hardeningDays: DateRange | null;
  combinedLeadDays: number | null;
  transplantBufferDays: number;
  fallSlowdownPercent: number;
  successionIntervalDays: number | null;
  successionCount: number | null;
  successionEndDate: string | null;
  state: RecommendationState;
  acceptedAt: string | null;
  overrideReason: string;
  warnings: string[];
  calculationVersion: string;
  inputSnapshot: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
};

export type GardenScheduleStage = {
  id: string;
  occurrenceId: string;
  sequence: number;
  kind: GardenStageKind;
  title: string;
  description: string;
  plannedDate: string;
  outputType: "recommendation" | "informational" | "actionable";
  status: "recommended" | "accepted" | "completed" | "overridden" | "archived";
  dedupKey: string;
  citations: SourceCitation[];
  explanation: string;
  warnings: string[];
  calculationVersion: string;
  inputSnapshot: Record<string, unknown>;
};

export type CoverCropGoal =
  | "nitrogen_fixation" | "nitrogen_scavenging" | "erosion_control" | "weed_suppression"
  | "biomass" | "pollinator_forage" | "compaction_reduction" | "soil_cover";

export type CropHealthObservation = {
  id: string;
  growingAreaId: string;
  cropPlanId: string | null;
  observedAt: string;
  inspectedCount: number;
  affectedCount: number;
  symptoms: string[];
  signs: string[];
  severity: "trace" | "low" | "moderate" | "high";
  distribution: string;
  trend: "new" | "stable" | "improving" | "worsening";
  notes: string;
  photoDataUrls: string[];
};

export type CropDiagnosis = {
  id: string;
  observationId: string;
  threatId: string;
  state: "possible" | "probable" | "visual" | "expert" | "lab_confirmed" | "ruled_out" | "inconclusive";
  confidence: number;
  supportingEvidence: string[];
  contradictingEvidence: string[];
  nextChecks: string[];
  confirmedAt: string | null;
};

export type TreatmentPlan = {
  id: string;
  observationId: string;
  diagnosisId: string | null;
  mitigationId: string;
  state: "recommended" | "accepted" | "completed" | "cancelled";
  productName: string;
  productRegistration: string;
  labelVersion: string;
  jurisdiction: string;
  eligibility: "unknown" | "review_required" | "allowed" | "prohibited";
  acceptedAt: string | null;
  completedAt: string | null;
  outcomeNotes: string;
};
