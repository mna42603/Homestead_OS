import { agricultureRegistry, type GardenMitigationDefinition, type GardenRiskDefinition } from "./agricultureConfig";
import { createEvent, getEventByDedupKey } from "./eventRepository";
import { loadGardenRecords, saveGardenMitigationPlan, type GardenMitigationPlan, type GardenRiskObservation } from "./gardenRecords";
import type { GrowingArea } from "./growingAreaStorage";
import { createTask, getTaskByDedupKey } from "./taskRepository";
import { ensureTaskSchedule } from "./taskScheduleSync";

export const GARDEN_RISK_RULE_VERSION = "garden-risk-rules-v1";
export type GardenPractice = "organic" | "conventional" | "biological" | "cultural" | "mechanical" | "user-defined";
export type RiskGuidanceInput = { area: GrowingArea; cropId: string; varietyId?: string | null; growthStage: string; season: string; regionId: string; practice: GardenPractice; observedRiskId?: string | null };
export type MitigationOption = { definition: GardenMitigationDefinition; compatible: boolean; includedBecause: string[]; excludedBecause: string[] };
export type RiskGuidance = { risks: GardenRiskDefinition[]; options: MitigationOption[]; missingInformation: string[]; explanation: string; contentPackVersion: string; ruleVersion: string };

function intersects(values: string[], candidates: string[]) { return !values.length || values.some((value) => candidates.includes(value)); }
function areaTags(area: GrowingArea) { return agricultureRegistry.typeById.get(area.typeId)?.compatibilityTags ?? []; }

export function recommendRiskGuidance(input: RiskGuidanceInput): RiskGuidance {
  const tags = areaTags(input.area), season = input.season.toLowerCase();
  const risks = agricultureRegistry.gardenRisks.filter((risk) =>
    risk.cropIds.includes(input.cropId) &&
    (!input.varietyId || !risk.varietyIds.length || risk.varietyIds.includes(input.varietyId)) &&
    intersects(risk.growthStages, [input.growthStage]) && intersects(risk.environmentTags, tags) &&
    intersects(risk.seasons, [season]) && intersects(risk.regionIds, [input.regionId]) &&
    (!input.observedRiskId || risk.id === input.observedRiskId || risk.lookAlikeRiskIds.includes(input.observedRiskId))
  );
  const relevantRiskIds = new Set(risks.map((risk) => risk.id));
  const options = agricultureRegistry.gardenMitigations
    .filter((item) => item.riskIds.some((id) => relevantRiskIds.has(id)))
    .map((definition) => {
      const excludedBecause: string[] = [], includedBecause: string[] = [];
      if (!definition.practiceCompatibility.includes(input.practice)) excludedBecause.push(`Not configured for the ${input.practice} practice setting.`);
      else includedBecause.push(`Compatible with the ${input.practice} practice setting.`);
      if (!definition.cropIds.includes(input.cropId)) excludedBecause.push("Not configured for this crop."); else includedBecause.push("Configured for this crop.");
      if (!intersects(definition.growthStages, [input.growthStage])) excludedBecause.push("Not configured for this growth stage.");
      if (!intersects(definition.environmentTags, tags)) excludedBecause.push("Not configured for this growing environment.");
      if (!intersects(definition.seasons, [season])) excludedBecause.push("Not configured for this season.");
      if (!intersects(definition.regionIds, [input.regionId])) excludedBecause.push("Outside the installed regional scope.");
      return { definition, compatible: excludedBecause.length === 0, includedBecause, excludedBecause };
    });
  const missingInformation = [!input.varietyId ? "Variety is not specified." : "", !input.observedRiskId ? "No risk has been selected from a field observation." : ""].filter(Boolean);
  return { risks, options, missingInformation, contentPackVersion: agricultureRegistry.datasetVersion, ruleVersion: GARDEN_RISK_RULE_VERSION, explanation: risks.length ? "Options are filtered by the crop, growth stage, growing environment, season, installed region, and configured practice. They support investigation and planning; they do not confirm a diagnosis or replace a product label." : "The installed offline catalog has no matching risk guidance for these inputs. Record the observation and consult a local extension or qualified professional when crop loss or safety is at stake." };
}

export function buildMitigationPlan(args: { observation: GardenRiskObservation; guidance: RiskGuidance; mitigationId: string; practice: GardenPractice; plannedDate: string }) {
  const option = args.guidance.options.find((item) => item.definition.id === args.mitigationId);
  if (!option) throw new Error("The mitigation is not part of this recommendation.");
  if (!option.compatible) throw new Error(option.excludedBecause.join(" "));
  const risk = agricultureRegistry.gardenRiskById.get(args.observation.riskId ?? "");
  if (!risk) throw new Error("Choose a catalog risk before creating a mitigation plan.");
  const stamp = new Date().toISOString();
  return {
    id: crypto.randomUUID(), observationId: args.observation.id, riskId: risk.id, mitigationId: option.definition.id,
    homesteadId: args.observation.homesteadId, growingAreaId: args.observation.growingAreaId, cropPlanId: args.observation.cropPlanId,
    placementId: args.observation.placementId, specimenId: args.observation.specimenId, practice: args.practice, plannedDate: args.plannedDate,
    status: "draft", taskId: null, scheduleId: null, calendarEventId: null, acceptedAt: null, completedAt: null, treatmentNotes: "",
    snapshot: { contentPackVersion: args.guidance.contentPackVersion, ruleVersion: args.guidance.ruleVersion, inputSnapshot: { observationId: args.observation.id, riskId: risk.id, mitigationId: option.definition.id, practice: args.practice, plannedDate: args.plannedDate }, missingInformation: args.guidance.missingInformation, confidence: risk.confidence, evidenceSourceIds: [...new Set([...risk.sourceIds, ...option.definition.sourceIds])], regionalScope: option.definition.regionIds, explanation: `${args.guidance.explanation} Included because: ${option.includedBecause.join(" ")}` },
    createdAt: stamp, updatedAt: stamp,
  } satisfies GardenMitigationPlan;
}

export function commitMitigationPlan(planId: string, storage: Storage = localStorage) {
  const plan = loadGardenRecords(storage).mitigationPlans.find((item) => item.id === planId);
  if (!plan) throw new Error("Mitigation plan not found.");
  const mitigation = agricultureRegistry.gardenMitigationById.get(plan.mitigationId);
  if (!mitigation) throw new Error("The selected mitigation is no longer available in the installed catalog.");
  const dedupKey = `garden:mitigation:${plan.id}`, detail = `${mitigation.name} for Garden observation ${plan.observationId} in growing area ${plan.growingAreaId}. General planning information only. ${mitigation.safety.productLabelRequired ? "Before any application, use the current product label and applicable local requirements. " : ""}Benefit: ${mitigation.expectedBenefit} Tradeoffs: ${mitigation.tradeoffs} Sources: ${plan.snapshot.evidenceSourceIds.join(", ")}; content pack ${plan.snapshot.contentPackVersion}; rules ${plan.snapshot.ruleVersion}.`;
  const priorTask = getTaskByDedupKey(dedupKey);
  const task = createTask({ id: `${plan.id}:task`, occurrenceId: `${plan.id}:task`, title: mitigation.name, description: detail, detail, dueDate: plan.plannedDate, done: false, source: "garden", sourceRecordId: plan.id, sourceRoutineId: plan.mitigationId, sourceOutputType: "actionable", dedupKey, generated: true, categoryId: "garden", priority: "normal", visibility: "household", sourceControlledFields: ["title", "description", "dueDate"], userOverriddenFields: [] });
  const synced = ensureTaskSchedule(task); if (!synced.ok) throw new Error(synced.message);
  const eventKey = `${dedupKey}:event`, priorEvent = getEventByDedupKey(eventKey);
  const event = createEvent({ title: mitigation.name, description: detail, categoryId: "garden", startDate: plan.plannedDate, startTime: "", endDate: plan.plannedDate, endTime: "", allDay: true, participantIds: [], visibility: "household", recurrence: "none", reminderMinutes: null, source: "garden", sourceRecordId: plan.id, sourceRoutineId: plan.mitigationId, sourceStageId: plan.mitigationId, outputType: "both", dedupKey: eventKey, generatedState: "generated", sourceControlledFields: ["title", "description", "startDate", "endDate"], userOverriddenFields: [], syncStatus: "current", adapterVersion: "garden-risk-v1", generated: true, linkedTaskIds: [task.id], location: plan.growingAreaId });
  const acceptedAt = plan.acceptedAt ?? new Date().toISOString();
  const saved = saveGardenMitigationPlan({ ...plan, status: "accepted", acceptedAt, taskId: task.id, scheduleId: synced.value.scheduleId, calendarEventId: event.id }, storage);
  return { plan: saved, created: { tasks: priorTask ? 0 : 1, events: priorEvent ? 0 : 1 }, reused: { tasks: priorTask ? 1 : 0, events: priorEvent ? 1 : 0 } };
}
