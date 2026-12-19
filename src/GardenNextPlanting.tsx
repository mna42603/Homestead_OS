import { useMemo, useState } from "react";
import { AlertTriangle, ArrowRight, CalendarPlus } from "lucide-react";
import { agricultureRegistry } from "./agricultureConfig";
import type { ClimateProfile } from "./climateProfile";
import { calculateCoverCropTiming, environmentForGrowingArea, type CoverCropTimingResult, type TerminationStrategy } from "./gardenTiming";
import type { GardenPlan } from "./gardenRecords";
import type { GrowingArea } from "./growingAreaStorage";
import { FieldHeading } from "./GardenFormHelp";
import "./gardenNextPlanting.css";

type Preview = { coverPlan: GardenPlan; cropId: string; plantingDate: string; strategy: TerminationStrategy; timing: CoverCropTimingResult };
type Props = { area: GrowingArea; climate: ClimateProfile; plans: GardenPlan[]; onConfirm: (preview: Preview) => void };
const format = (value: string | null) => value ? new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }).format(new Date(`${value}T00:00:00Z`)) : "Not available";

export function GardenNextPlanting({ area, climate, plans, onConfirm }: Props) {
  const eligible = useMemo(() => plans.filter((plan) => plan.status === "accepted" && plan.placementRelationship === "cover-crop" && !plans.some((candidate) => candidate.predecessorPlanId === plan.id && !["cancelled", "declined"].includes(candidate.status))), [plans]);
  const [coverPlanId, setCoverPlanId] = useState(""), [cropId, setCropId] = useState(""), [plantingDate, setPlantingDate] = useState(""), [mode, setMode] = useState<"interval" | "planting-green">("interval"), [preview, setPreview] = useState<Preview | null>(null), [error, setError] = useState("");
  if (!eligible.length) return null;
  const coverPlan = eligible.find((plan) => plan.id === coverPlanId) ?? eligible[0];
  const crops = agricultureRegistry.crops.filter((crop) => crop.compatibleTags.some((tag) => agricultureRegistry.typeById.get(area.typeId)?.compatibilityTags.includes(tag)));
  const calculate = () => {
    if (!cropId || !plantingDate) { setError("Choose the next crop and its planting date before previewing the handoff."); return; }
    const components = (coverPlan.coverCropLifecycle?.componentIds ?? [coverPlan.cropId]).map((id) => agricultureRegistry.coverCropById.get(id)).filter((item): item is NonNullable<typeof item> => Boolean(item));
    if (!components.length) { setError("The cover-crop components are unavailable; the handoff cannot be calculated safely."); return; }
    const strategy: TerminationStrategy = mode === "planting-green" ? { type: "planting-green" } : { type: "before-next-crop", method: "mechanical", leadDays: [14, 21] };
    const sow = coverPlan.stages.find((stage) => stage.stageId === "sow-cover-crop");
    const timing = calculateCoverCropTiming({ components, climate, environment: environmentForGrowingArea(area), selectedPlantingDate: sow?.selectedDate ?? undefined, actualPlantingDate: sow?.actualDate ?? undefined, observedEmergenceDate: coverPlan.stages.find((stage) => stage.stageId === "emergence-check")?.actualDate ?? undefined, nextCropDate: plantingDate, terminationStrategy: strategy });
    setPreview({ coverPlan, cropId, plantingDate, strategy, timing }); setError("");
  };
  return <section className="next-planting-card">
    <div><span className="eyebrow">Continue this planting-area chain</span><h4>Add next planting after a cover crop</h4><p>Preview the handoff first. Nothing moves or gets created until you confirm.</p></div>
    <div className="next-planting-fields">
      {eligible.length > 1 && <label><FieldHeading label="Cover-crop plan" required help="Choose the accepted cover-crop plan whose open end you want to continue." /><select value={coverPlan.id} onChange={(event) => { setCoverPlanId(event.target.value); setPreview(null); }}>{eligible.map((plan) => <option key={plan.id} value={plan.id}>{agricultureRegistry.coverCropById.get(plan.cropId)?.name ?? plan.cropId} · {plan.placementLabel}</option>)}</select></label>}
      <label><FieldHeading label="Next crop" required help="This creates a distinct successor plan linked to the cover crop. It does not replace or rename either plan." /><select value={cropId} onChange={(event) => { setCropId(event.target.value); setPreview(null); }}><option value="">Choose the next crop</option>{crops.map((crop) => <option value={crop.id} key={crop.id}>{crop.name}</option>)}</select></label>
      <label><FieldHeading label="Selected planting date" required help="Your exact date remains authoritative. Guidance and warnings recalculate around it without silently moving it." /><input type="date" value={plantingDate} onChange={(event) => { setPlantingDate(event.target.value); setPreview(null); }} /></label>
      <label><FieldHeading label="Handoff strategy" required help="A preplant interval terminates the cover crop before planting. Planting green intentionally uses the same day and may increase water, residue, pest, or establishment risk." /><select value={mode} onChange={(event) => { setMode(event.target.value as typeof mode); setPreview(null); }}><option value="interval">Mechanical termination 14–21 days before</option><option value="planting-green">Planting green / same day</option></select></label>
    </div>
    {error && <p className="form-error" role="alert">{error}</p>}
    {!preview ? <button data-process-action className="primary" type="button" onClick={calculate}><CalendarPlus />Preview handoff</button> : <div className="handoff-preview">
      <div><b>{agricultureRegistry.coverCropById.get(preview.coverPlan.cropId)?.name ?? preview.coverPlan.cropId}</b><span>Cover crop</span></div><ArrowRight /><div><b>{format(preview.timing.recommendedTerminationWindow?.start ?? null)} – {format(preview.timing.recommendedTerminationWindow?.end ?? null)}</b><span>{preview.strategy.type === "planting-green" ? "Same-day planting-green handoff" : "Recommended termination window"}</span></div><ArrowRight /><div><b>{agricultureRegistry.cropById.get(preview.cropId)?.name}</b><span>Plant {format(preview.plantingDate)}</span></div>
      {preview.timing.warnings.length > 0 && <ul>{preview.timing.warnings.map((warning) => <li key={warning.code}><AlertTriangle />{warning.message}</li>)}</ul>}
      <p>The accepted cover-crop dates and observations remain unchanged. Confirmation adds a linked successor and updates only untouched future termination guidance.</p>
      <div className="planner-actions"><button type="button" onClick={() => setPreview(null)}>Change choices</button><button data-process-action className="primary" type="button" onClick={() => onConfirm(preview)}>Confirm and create next plan</button></div>
    </div>}
  </section>;
}

export type { Preview as NextPlantingPreview };
