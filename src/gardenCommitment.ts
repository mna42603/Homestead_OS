import { agricultureRegistry } from "./agricultureConfig";
import { buildCoverCropLifecycle } from "./gardenCoverCrop";
import { calculateCoverCropTiming, type CoverCropTimingRequest } from "./gardenTiming";
import { createEvent, getEventByDedupKey } from "./eventRepository";
import { createPlacement, createSpecimen, loadGardenRecords, saveGardenPlan, type GardenPlan, type GardenPlanStage } from "./gardenRecords";
import { createTask, getTaskByDedupKey } from "./taskRepository";
import { ensureTaskSchedule } from "./taskScheduleSync";

export type CommitResult = { plan: GardenPlan; created: { placement: boolean; specimens: number; tasks: number; events: number }; reused: { placement: boolean; specimens: number; tasks: number; events: number } };

export function gardenStageInstructions(plan: GardenPlan, stage: GardenPlanStage) {
  const crop = agricultureRegistry.cropById.get(plan.cropId)?.name ?? "this crop";
  return `${stage.label}: ${crop}${plan.placementLabel ? ` in ${plan.placementLabel}` : ""}. Planned for ${stage.selectedDate}.`;
}

function stageDetail(plan: GardenPlan, stage: GardenPlanStage) {
  const warning = plan.warnings.length ? ` Advisory: ${plan.warnings.join(" ")}` : "";
  return `${gardenStageInstructions(plan, stage)} Source plan ${plan.id}; growing area ${plan.growingAreaId}; placement ${plan.placementId ?? "pending"}. Recommendation rules ${plan.recommendationRuleVersion}; catalog ${plan.recommendationCatalogVersion}.${warning}`;
}

export function commitGardenPlan(planId: string, storage: Storage = localStorage): CommitResult {
  const records = loadGardenRecords(storage); let current = records.plans.find((item) => item.id === planId);
  if (!current) throw new Error("Garden plan not found.");
  if (current.placementRelationship === "cover-crop" && !current.coverCropLifecycle) {
    const raw = current.recommendationSnapshot.timing;
    if (raw && typeof raw === "object") {
      const snapshot = raw as CoverCropTimingRequest;
      const components = (snapshot as unknown as { componentIds?: string[] }).componentIds?.map((id) => agricultureRegistry.coverCropById.get(id)).filter((item): item is NonNullable<typeof item> => Boolean(item)) ?? [agricultureRegistry.coverCropById.get(current.cropId)].filter((item): item is NonNullable<typeof item> => Boolean(item));
      if (components.length && snapshot.climate && snapshot.environment && snapshot.terminationStrategy) {
        const timing = calculateCoverCropTiming({ ...snapshot, components });
        const built = buildCoverCropLifecycle({ components, timing, terminationStrategy: snapshot.terminationStrategy, selectedSowingDate: current.stages.find((stage) => stage.stageId === "sow-cover-crop")?.selectedDate, predecessorPlanId: current.predecessorPlanId });
        const legacyById = new Map(current.stages.map((stage) => [stage.stageId, stage]));
        current = saveGardenPlan({ ...current, coverCropLifecycle: built.lifecycle, stages: built.stages.map((stage) => { const legacy = legacyById.get(stage.stageId); return legacy ? { ...stage, id: legacy.id, selectedDate: legacy.selectedDate ?? stage.selectedDate, actualDate: legacy.actualDate, taskId: legacy.taskId, scheduleId: legacy.scheduleId, calendarEventId: legacy.calendarEventId } : stage; }) }, storage);
      }
    }
  }
  if (!current.userProceedWithDates && ["high-risk", "unsuitable"].includes(current.advisoryState)) throw new Error("Confirm ‘Proceed with my dates’ before accepting this high-risk plan.");
  const enabled = current.stages.filter((stage) => stage.enabled && stage.selectedDate);
  if (!enabled.length) throw new Error("Choose at least one dated stage before accepting the plan.");
  const created = { placement: false, specimens: 0, tasks: 0, events: 0 }, reused = { placement: false, specimens: 0, tasks: 0, events: 0 };
  const sortedDates = enabled.map((stage) => stage.selectedDate!).sort();
  const existingPlacement = records.placements.find((item) => item.cropPlanId === current.id && item.relationship === (current.placementRelationship ?? "primary"));
  const placement = existingPlacement ?? createPlacement({
    homesteadId: current.homesteadId, growingAreaId: current.growingAreaId, cropPlanId: current.id,
    cropId: current.cropId, varietyId: current.varietyId, quantity: current.quantity, spacing: current.spacing, spacingSnapshot: current.spacingSnapshot,
    scope: current.placementScope, scopeLabel: current.placementLabel, coordinates: current.placementCoordinates ?? null,
    plannedStartDate: sortedDates[0], plannedEndDate: sortedDates[sortedDates.length - 1], actualStartDate: null, actualEndDate: null,
    status: "planned", relationship: current.placementRelationship ?? "primary", relatedPlacementIds: current.predecessorPlanId ? records.placements.filter((item) => item.cropPlanId === current.predecessorPlanId).map((item) => item.id) : [],
  }, storage);
  if (existingPlacement) reused.placement = true; else created.placement = true;
  const linkedPlan = { ...current, placementId: placement.id };

  const crop = agricultureRegistry.cropById.get(current.cropId);
  const specimenIds = [...current.specimenIds];
  if (current.trackIndividualSpecimens && crop?.lifecycle === "perennial") {
    for (let index = 0; index < current.quantity; index += 1) {
      const tag = `${crop.name} ${index + 1}`;
      const prior = loadGardenRecords(storage).specimens.find((item) => item.placementId === placement.id && item.tag === tag);
      const specimen = prior ?? createSpecimen({ id: `${current.id}:specimen:${index + 1}`, homesteadId: current.homesteadId, tag, plantId: current.cropId, varietyId: current.varietyId, rootstock: "", graft: "", source: "Garden plan", pollinationGroup: "", acquisitionDate: null, plantingDate: sortedDates[0], growingAreaId: current.growingAreaId, placementId: placement.id, locationLabel: current.placementLabel, coordinates: current.placementCoordinates ?? null, status: "planned", predecessorSpecimenId: null, replacementSpecimenId: null }, storage);
      if (!specimenIds.includes(specimen.id)) specimenIds.push(specimen.id);
      if (prior) reused.specimens += 1; else created.specimens += 1;
    }
  }

  const stages = current.stages.map((stage) => {
    if (!stage.enabled || !stage.selectedDate) return stage;
    const dedupKey = `garden:${current.id}:${stage.stageId}:${stage.selectedDate}`;
    const actionable = stage.outputType !== "informational";
    let taskId: string | null = null, scheduleId: string | null = null;
    if (actionable) {
      const priorTask = getTaskByDedupKey(dedupKey);
      const task = createTask({
        id: `${current.id}:${stage.stageId}`, occurrenceId: `${current.id}:${stage.stageId}`, title: stage.label,
        workInstructions: gardenStageInstructions(linkedPlan, stage), description: stageDetail(linkedPlan, stage), detail: stageDetail(linkedPlan, stage), dueDate: stage.selectedDate,
        done: false, source: "garden", sourceRecordId: current.id, sourceRoutineId: stage.stageId,
        sourceOutputType: "actionable", dedupKey, generated: true, categoryId: "garden", priority: "normal", visibility: "household",
        sourceControlledFields: ["title", "description", "dueDate"], userOverriddenFields: current.manualOverrideStageIds.includes(stage.stageId) ? ["dueDate"] : [],
      });
      const synced = ensureTaskSchedule(task); if (!synced.ok) throw new Error(synced.message);
      taskId = task.id; scheduleId = synced.value.scheduleId;
      if (priorTask) reused.tasks += 1; else created.tasks += 1;
    }
    const eventKey = `${dedupKey}:event`, priorEvent = getEventByDedupKey(eventKey);
    const calendar = createEvent({ title: stage.label, description: stageDetail(linkedPlan, stage), categoryId: "garden", startDate: stage.selectedDate, startTime: "", endDate: stage.selectedDate, endTime: "", allDay: true, participantIds: [], visibility: "household", recurrence: "none", reminderMinutes: null, source: "garden", sourceRecordId: current.id, sourceRoutineId: stage.stageId, sourceStageId: stage.stageId, outputType: actionable ? "both" : "informational", dedupKey: eventKey, generatedState: "generated", sourceControlledFields: ["title", "description", "startDate", "endDate"], userOverriddenFields: [], syncStatus: "current", adapterVersion: "garden-plan-v1", generated: true, linkedTaskIds: taskId ? [taskId] : [], location: current.placementLabel || current.growingAreaId });
    if (priorEvent) reused.events += 1; else created.events += 1;
    return { ...stage, taskId, scheduleId, calendarEventId: calendar.id };
  });
  const acceptedAt = current.acceptedAt ?? new Date().toISOString();
  const plan = saveGardenPlan({ ...current, status: "accepted", acceptedAt, placementId: placement.id, specimenIds, stages }, storage);
  return { plan, created, reused };
}

export function recordActualGardenDate(planId: string, stageId: GardenPlanStage["stageId"], actualDate: string, storage: Storage = localStorage) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(actualDate)) throw new Error("Use a valid local date.");
  const plan = loadGardenRecords(storage).plans.find((item) => item.id === planId); if (!plan) throw new Error("Garden plan not found.");
  return saveGardenPlan({ ...plan, stages: plan.stages.map((stage) => stage.stageId === stageId ? { ...stage, actualDate } : stage) }, storage);
}
