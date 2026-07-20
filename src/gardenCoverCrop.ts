import type { CoverCropDefinition } from "./agricultureConfig";
import { addDateOnlyDays, type CoverCropTimingResult, type DateWindow, type TerminationStrategy } from "./gardenTiming";
import type { CoverCropLifecycle, GardenPlanStage } from "./gardenRecords";

const uid = () => crypto.randomUUID();
const midpoint = (window: DateWindow | null) => window ? addDateOnlyDays(window.start, Math.floor((Date.parse(`${window.end}T00:00:00Z`) - Date.parse(`${window.start}T00:00:00Z`)) / 172800000)) : null;

export function buildCoverCropLifecycle(input: {
  components: CoverCropDefinition[];
  timing: CoverCropTimingResult;
  terminationStrategy: TerminationStrategy;
  selectedSowingDate?: string | null;
  predecessorPlanId?: string | null;
  nextCropPlanId?: string | null;
  nextCropDate?: string | null;
}): { lifecycle: CoverCropLifecycle; stages: GardenPlanStage[] } {
  const name = input.components.map((item) => item.name).join(" + ");
  const sowDate = input.selectedSowingDate ?? midpoint(input.timing.effectiveSowingWindow);
  const terminationDate = midpoint(input.timing.recommendedTerminationWindow);
  const terminationMethod = input.terminationStrategy.type === "before-next-crop" ? input.terminationStrategy.method : input.terminationStrategy.type;
  const winterKilled = input.terminationStrategy.type === "winter-kill";
  const separationDays = input.terminationStrategy.type === "before-next-crop" ? input.terminationStrategy.leadDays[0] : 0;
  const stages: GardenPlanStage[] = [
    { id: uid(), stageId: "sow-cover-crop", label: `Sow ${name}`, recommendedWindow: input.timing.recommendedSowingWindow, selectedDate: sowDate, actualDate: null, enabled: true, outputType: "actionable", taskId: null, scheduleId: null, calendarEventId: null },
    { id: uid(), stageId: "germination-check", label: "Expected cover-crop germination", recommendedWindow: input.timing.predictedGerminationWindow, selectedDate: midpoint(input.timing.predictedGerminationWindow), actualDate: null, enabled: Boolean(input.timing.predictedGerminationWindow), outputType: "informational", taskId: null, scheduleId: null, calendarEventId: null },
    { id: uid(), stageId: "emergence-check", label: "Check emergence and establishment", recommendedWindow: input.timing.predictedEmergenceWindow, selectedDate: midpoint(input.timing.predictedEmergenceWindow), actualDate: input.timing.observedEmergence?.date ?? null, enabled: true, outputType: "actionable", taskId: null, scheduleId: null, calendarEventId: null },
    { id: uid(), stageId: "winter-survival", label: winterKilled ? "Expected winter-kill window" : "Check winter survival or dormancy", recommendedWindow: winterKilled ? input.timing.recommendedTerminationWindow : null, selectedDate: winterKilled ? terminationDate : null, actualDate: null, enabled: true, outputType: winterKilled ? "informational" : "actionable", taskId: null, scheduleId: null, calendarEventId: null },
    { id: uid(), stageId: "termination-readiness", label: "Check termination readiness", recommendedWindow: input.timing.recommendedTerminationWindow, selectedDate: terminationDate, actualDate: null, enabled: !winterKilled && Boolean(terminationDate), outputType: "actionable", taskId: null, scheduleId: null, calendarEventId: null },
    { id: uid(), stageId: "terminate-cover-crop", label: `Begin ${terminationMethod} termination`, recommendedWindow: input.timing.recommendedTerminationWindow, selectedDate: winterKilled ? null : terminationDate, actualDate: null, enabled: !winterKilled && Boolean(terminationDate), outputType: "actionable", taskId: null, scheduleId: null, calendarEventId: null },
    { id: uid(), stageId: "termination-completion", label: "Complete cover-crop termination", recommendedWindow: input.timing.recommendedTerminationWindow, selectedDate: winterKilled ? null : terminationDate, actualDate: null, enabled: !winterKilled && Boolean(terminationDate), outputType: "actionable", taskId: null, scheduleId: null, calendarEventId: null },
    { id: uid(), stageId: "termination-verification", label: "Verify termination effectiveness", recommendedWindow: terminationDate ? { start: addDateOnlyDays(terminationDate, 3), end: addDateOnlyDays(terminationDate, 10) } : null, selectedDate: terminationDate ? addDateOnlyDays(terminationDate, 7) : null, actualDate: null, enabled: Boolean(terminationDate), outputType: "actionable", taskId: null, scheduleId: null, calendarEventId: null },
    { id: uid(), stageId: "prepare-following-crop", label: "Confirm area is ready for the following crop", recommendedWindow: input.nextCropDate ? { start: input.nextCropDate, end: input.nextCropDate } : null, selectedDate: input.nextCropDate ?? null, actualDate: null, enabled: Boolean(input.nextCropDate), outputType: "actionable", taskId: null, scheduleId: null, calendarEventId: null },
  ];
  const lifecycle: CoverCropLifecycle = {
    componentIds: input.components.map((item) => item.id),
    soilHealthGoals: [...new Set(input.components.flatMap((item) => item.goals))],
    predecessorPlanId: input.predecessorPlanId ?? null,
    nextCropPlanId: input.nextCropPlanId ?? null,
    winterState: winterKilled ? "pending" : input.components.some((item) => item.winterBehavior === "winter-hardy") ? "pending" : "not-applicable",
    emergenceCondition: "",
    terminationMethod,
    nextCropStrategy: input.terminationStrategy.type === "planting-green" ? "planting-green" : input.nextCropDate ? "preplant-interval" : "open",
    separationDays,
    terminationEffective: null,
    followingCropReady: null,
  };
  return { lifecycle, stages };
}
