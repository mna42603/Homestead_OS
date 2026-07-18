export type ProvenanceStatus = "imported" | "derived" | "curated" | "user";
export type ReviewState = "unreviewed" | "accepted" | "rejected" | "superseded";

export type PlantTaxon = { id: string; acceptedScientificName: string; rank: string; family: string | null; parentTaxonId: string | null; externalIds: Record<string, string> };
export type TaxonSynonym = { id: string; taxonId: string; scientificName: string; sourceId: string };
export type PlantCommonName = { id: string; taxonId: string; name: string; language: string; region: string | null };
export type PlantUse = "produce" | "fruit" | "nut" | "herb" | "spice" | "flower" | "ornamental" | "medicinal" | "native_habitat" | "pollinator_support" | "cover_crop" | "forage" | "living_mulch" | "other";
export type CultivatedPlant = { id: string; taxonId: string; displayName: string; uses: PlantUse[]; gardenReady: boolean; catalogReleaseId: string };
export type PlantVariety = { id: string; cultivatedPlantId: string; name: string; kind: "cultivar" | "hybrid" | "landrace" | "rootstock" | "strain" | "user_selection"; regionalNotes: string; userOverrides: Record<string, unknown> };
export type UserDefinedPlant = { id: string; displayName: string; taxonId: string | null; stableUserKey: string; archived: boolean; createdAt: string; updatedAt: string };

export type SourceRegistryRecord = {
  id: string; provider: string; sourceType: string; dataset: string; version: string; retrievedAt: string;
  geography: string; jurisdiction: string; supportedFields: string[]; license: string; attribution: string;
  commercialUse: "allowed" | "blocked" | "unknown"; redistribution: "allowed" | "blocked" | "unknown";
  modification: "allowed" | "blocked" | "unknown"; checksum: string; reviewState: ReviewState;
};
export type ImportBatch = { id: string; sourceId: string; sourceVersion: string; checksum: string; startedAt: string; completedAt: string | null; status: "staged" | "validated" | "published" | "failed" | "rolled_back" };
export type RawCatalogRecord = { id: string; batchId: string; sourceRecordId: string; raw: unknown; checksum: string };
export type NormalizedCatalogRecord = { id: string; batchId: string; sourceRecordId: string; entityType: string; value: Record<string, unknown>; validationWarnings: string[] };
export type TaxonMatchResult = { recordId: string; state: "matched" | "ambiguous" | "unmatched"; taxonId: string | null; candidates: string[]; explanation: string };
export type FieldAssertion = { id: string; entityId: string; fieldPath: string; assertedValue: unknown; originalValue: unknown; normalizedValue: unknown; unit: string | null; sourceId: string; sourceRecordId: string; sourceVersion: string; geography: string; evidenceGrade: string; confidence: number; status: ProvenanceStatus; reviewState: ReviewState; supersedesId: string | null };
export type CatalogConflict = { id: string; entityId: string; fieldPath: string; assertionIds: string[]; selectedAssertionId: string | null; reason: string; resolvedAt: string | null };
export type CatalogRelease = { id: string; version: string; publishedAt: string; sourceVersions: Record<string, string>; assertionIds: string[]; attributionBundle: Array<{ sourceId: string; attribution: string; license: string }>; previousReleaseId: string | null; status: "active" | "rolled_back" };

export type CompanionMechanism = "beneficial_insect_attraction" | "pollinator_support" | "trap_crop" | "pest_masking" | "host_overlap" | "nitrogen_fixation" | "nutrient_competition" | "water_root_light_competition" | "shade_wind_support" | "living_mulch" | "weed_suppression" | "allelopathy" | "physical_support" | "harvest_trellis_conflict";
export type RotationRelationship = { id: string; predecessorPlantId: string; successorPlantId: string; minimumYears: number; familyConflict: boolean; sharedThreatIds: string[]; nutrientEffect: string; residueRisk: string; allelopathyRisk: string; evidenceGrade: string; sourceIds: string[] };

export type HostRelationship = { id: string; plantId: string; varietyId: string | null; threatId: string; hostStatus: "primary" | "secondary" | "vector" | "alternate" | "unknown"; affectedStages: string[]; affectedParts: string[]; symptoms: string[]; signs: string[]; geography: string; season: string; evidenceGrade: string; sourceIds: string[] };
export type ScoutingPlan = { id: string; growingAreaId: string; cropPlanId: string | null; frequencyDays: number; samplingMethod: string; plantParts: string[]; trapTypes: string[]; threshold: string; participantIds: string[]; instructions: string };
export type BiologicalThreat = { id: string; threatClass: string; acceptedName: string; regulatedStatus: "not_known" | "possible" | "regulated" | "reportable"; jurisdictionPackVersion: string | null };
export type AbioticDisorder = { id: string; name: string; contributingFactors: string[]; correctiveChecks: string[] };

export type ActiveSubstance = { id: string; name: string; modeOfActionGroup: string; regulatorIds: Record<string, string> };
export type CommercialProduct = { id: string; name: string; registrationNumber: string; activeSubstances: Array<{ activeSubstanceId: string; percentage: number }>; registrationStatus: "active" | "cancelled" | "unknown" };
export type ProductLabelVersion = { id: string; productId: string; stampedDate: string; effectiveFrom: string; effectiveTo: string | null; sourceDocument: string; checksum: string; retrievedAt: string };
export type ProductLabeledUse = { id: string; labelVersionId: string; cropOrSite: string; targetThreatId: string; method: string; rate: string; maximumApplications: number | null; retreatmentInterval: string; preHarvestInterval: string; restrictedEntryInterval: string; grazingRestrictions: string; ppe: string[]; environmentalRestrictions: string[] };
export type OrganicEligibility = { id: string; productId: string; labelVersionId: string; jurisdiction: string; certificationProgram: string; rulePackVersion: string; useId: string; state: "unknown" | "review" | "allowed" | "prohibited"; certifierApprovalId: string | null; reviewedAt: string };
export type TreatmentApplication = { id: string; treatmentPlanId: string; labelVersionId: string | null; appliedAt: string; rate: string; area: string; weather: Record<string, unknown>; ppe: string[]; restrictions: string[]; inventoryUsage: Record<string, number>; expenseId: string | null };
export type TreatmentOutcome = { id: string; applicationId: string; evaluatedAt: string; beforeAffectedCount: number; afterAffectedCount: number; beforeSeverity: string; afterSeverity: string; phytotoxicity: string; nonTargetEffects: string; effectiveness: string; suspectedResistance: boolean; cost: number | null; laborMinutes: number | null; correctedDiagnosisId: string | null };
