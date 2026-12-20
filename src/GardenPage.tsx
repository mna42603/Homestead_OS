import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { Archive, Box, CalendarRange, Check, CirclePlus, Copy, Droplets, Grape, Layers3, Leaf, MonitorUp, Mountain, PackageOpen, PanelsTopLeft, Pencil, RefreshCcw, Rows3, Ruler, Sprout, Sun, TentTree, Trash2, Trees, Warehouse, X } from "lucide-react";
import { agricultureRegistry, fieldOptions, visibleFields, type FieldDefinition } from "./agricultureConfig";
import { calculateGrowingArea, defaultDimensionUnit, dimensionKind, measurement, type DimensionMap } from "./agricultureMeasurements";
import { deriveClimateProfile, saveClimateProfile, type ClimateProfile } from "./climateProfile";
import { compatibleReassignmentTargets, inspectGrowingAreaDependencies, reassignGrowingAreaDependencies } from "./growingAreaLifecycle";
import {
  archiveGrowingArea,
  copyGrowingArea,
  createGrowingArea,
  loadGrowingAreas,
  materialChangePreview,
  permanentlyDeleteGrowingArea,
  restoreGrowingArea,
  updateGrowingArea,
  type GrowingArea,
  type GrowingAreaDependency,
  type GrowingAreaDraft,
  type GrowingAreaStatus,
} from "./growingAreaStorage";
import { GardenLocationPicker } from "./GardenLocationPicker";
import { GardenPlanningPanel } from "./GardenPlanningPanel";
import { listGardenPlans, listPlacements, type PlacementScope } from "./gardenRecords";
import { cropDisplayName } from "./gardenPlanBuilder";
import { lastUsedGardenBedId, logGardenNote, plantSomething } from "./gardenQuickActions";
import "./calmModule.css";
import { PlantLibrary } from "./PlantLibrary";
import { FieldHeading, HelpTip, fieldHelp } from "./GardenFormHelp";
import { recommendCrops } from "./suitabilityEngine";
import { planningSeasonsForGrowingArea, type PlanningSeason } from "./gardenTiming";
import { activeFarmContextId } from "./contextModel";
import "./garden.css";
import "./gardenPhase1.css";
import "./gardenReview.css";
import "./gardenFormHelp.css";
import "./gardenDetailActions.css";
import "./gardenClimateControls.css";
import "./gardenInfoCards.css";
import "./gardenHavenLayout.css";

import { controlClass } from "./controlSystem";
import { OperationalState } from "./OperationalState";
import { useModalSurface } from "./components/AccessibleDialog";

const dimensionLabels: Record<string, string> = { length: "Length", width: "Width", height: "Height", depth: "Soil depth", containerVolume: "Container capacity", siteCount: "Growing sites", levelCount: "Rack levels" };
const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const formatTimingWindow = (value: { start: string; end: string } | null) => !value ? "Unknown" : value.start === value.end ? value.start : `${value.start} – ${value.end}`;
const categoryIcons: Record<string, typeof Sprout> = { "outdoor-ground": Sprout, "raised-beds": Layers3, containers: Box, "season-extension": TentTree, greenhouses: Warehouse, "controlled-environments": MonitorUp, "perennial-areas": Trees };
const typeIcons: Record<string, typeof Sprout> = { "in-ground-garden": Sprout, "permanent-no-till-bed": Rows3, "raised-soil-bed": Layers3, "wood-raised-bed": Layers3, "metal-raised-bed": Layers3, "grow-bag": PackageOpen, "pot-container": Box, "wicking-bed": Droplets, "low-tunnel": TentTree, "cold-frame": PanelsTopLeft, "high-tunnel": TentTree, "freestanding-greenhouse": Warehouse, "passive-solar-greenhouse": Sun, walipini: Mountain, orchard: Trees, "berry-patch": Grape, "hydroponic-system": Droplets, "indoor-growing-rack": MonitorUp };

function emptyDraft(): GrowingAreaDraft {
  return { homesteadId: activeFarmContextId(), name: "", description: "", typeId: "", status: "active", shape: "rectangle", dimensions: {}, quantity: 1, capacity: null, parentAreaId: null, mapLocationId: null, location: null, attributes: {}, tags: [], userOverrides: { detailsLater: true } };
}

function draftFrom(area: GrowingArea): GrowingAreaDraft {
  return { homesteadId: area.homesteadId, name: area.name, description: area.description, typeId: area.typeId, status: area.status, shape: area.shape, dimensions: area.dimensions, quantity: area.quantity, capacity: area.capacity, parentAreaId: area.parentAreaId, mapLocationId: area.mapLocationId, location: area.location ?? null, attributes: area.attributes, tags: area.tags, userOverrides: area.userOverrides };
}

export function GardenPage() {
  const [showPlantLibrary, setShowPlantLibrary] = useState(false);
  const [areas, setAreas] = useState(() => loadGrowingAreas({ includeArchived: true }));
  const [climate, setClimate] = useState(deriveClimateProfile);
  const [selectedId, setSelectedId] = useState(() => sessionStorage.getItem("hearthland.open-growing-area") ?? areas[0]?.id ?? "");
  const [showArchived, setShowArchived] = useState(false);
  const [scheduleSeason, setScheduleSeason] = useState<PlanningSeason>("spring");
  const [mode, setMode] = useState<"create" | "edit" | null>(null);
  const [draft, setDraft] = useState<GrowingAreaDraft>(emptyDraft);
  const [expectedUpdatedAt, setExpectedUpdatedAt] = useState("");
  const [removeTarget, setRemoveTarget] = useState<GrowingArea | null>(null);
  const [copyTarget, setCopyTarget] = useState<GrowingArea | null>(null);
  const [copyName, setCopyName] = useState("");
  const [dependencies, setDependencies] = useState<GrowingAreaDependency[]>([]);
  const [reassignTo, setReassignTo] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const gardenFormRef = useRef<HTMLFormElement | null>(null);
  const plantTriggerRef = useRef<HTMLButtonElement | null>(null);
  const noteTriggerRef = useRef<HTMLButtonElement | null>(null);
  const plantFormRef = useRef<HTMLFormElement | null>(null);
  const noteFormRef = useRef<HTMLFormElement | null>(null);
  const planningDisclosureRef = useRef<HTMLDetailsElement | null>(null);
  const [recordsTick, setRecordsTick] = useState(0);
  const [gardenFilter, setGardenFilter] = useState<"growing" | "coming" | "beds">("growing");
  const [plantingOpen, setPlantingOpen] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);
  const [plantCropId, setPlantCropId] = useState(agricultureRegistry.crops[0]?.id ?? "");
  const [plantAreaId, setPlantAreaId] = useState("");
  const [plantVarietyId, setPlantVarietyId] = useState("");
  const [plantMethodId, setPlantMethodId] = useState("");
  const [plantQuantity, setPlantQuantity] = useState("1");
  const [plantSpacing, setPlantSpacing] = useState("");
  const [plantScope, setPlantScope] = useState<PlacementScope>("whole-area");
  const [plantPlacementLabel, setPlantPlacementLabel] = useState("");
  const [plantDate, setPlantDate] = useState("");
  const [plantCompanions, setPlantCompanions] = useState<string[]>([]);
  const [plantFollowOn, setPlantFollowOn] = useState<"open" | "immediate">("open");
  const [plantCoverCropId, setPlantCoverCropId] = useState(agricultureRegistry.coverCrops[0]?.id ?? "");
  const [plantError, setPlantError] = useState("");
  const [notePlacementId, setNotePlacementId] = useState("");
  const [noteText, setNoteText] = useState("");
  const [notePhoto, setNotePhoto] = useState("");
  const [noteHarvest, setNoteHarvest] = useState("");
  const [notePest, setNotePest] = useState("");
  const [noteDate, setNoteDate] = useState("");
  const [noteError, setNoteError] = useState("");
  const copyDialogRef = useRef<HTMLFormElement | null>(null);
  const removeDialogRef = useRef<HTMLElement | null>(null);
  useEffect(() => { const pending = sessionStorage.getItem("hearthland.open-growing-area"); if (pending) { sessionStorage.removeItem("hearthland.open-growing-area"); setSelectedId(pending); } }, []);

  const visibleAreas = areas.filter((area) => showArchived || area.status !== "archived");
  const selected = areas.find((area) => area.id === selectedId) ?? visibleAreas[0] ?? null;
  const selectedType = selected ? agricultureRegistry.typeById.get(selected.typeId) : undefined;
  const planningSeasons: PlanningSeason[] = selected ? planningSeasonsForGrowingArea(selected) : ["spring", "fall"];
  const effectiveScheduleSeason = planningSeasons.includes(scheduleSeason) ? scheduleSeason : planningSeasons[0];
  const recommendations = useMemo(() => selected && selectedType ? recommendCrops(selected, climate, effectiveScheduleSeason) : [], [selected, selectedType, climate, effectiveScheduleSeason]);
  const type = agricultureRegistry.typeById.get(draft.typeId);
  const categoryId = type?.categoryId ?? agricultureRegistry.categories[0]?.id ?? "";
  const availableTypes = agricultureRegistry.types.filter((item) => item.categoryId === categoryId && !item.deprecated);
  const calculation = type ? calculateGrowingArea(type, draft.dimensions, draft.quantity) : null;
  const editing = mode === "edit" ? areas.find((area) => area.id === selectedId) ?? null : null;
  const editPreview = editing ? materialChangePreview(editing, draft, inspectGrowingAreaDependencies(editing.id)) : null;

  useEffect(() => { if (scheduleSeason !== effectiveScheduleSeason) setScheduleSeason(effectiveScheduleSeason); }, [scheduleSeason, effectiveScheduleSeason]);

  function refresh(preferredId?: string) {
    const next = loadGrowingAreas({ includeArchived: true });
    setAreas(next);
    setSelectedId(preferredId && next.some((area) => area.id === preferredId) ? preferredId : next.find((area) => area.status !== "archived")?.id ?? next[0]?.id ?? "");
  }

  function openCreate() { setMode("create"); setDraft(emptyDraft()); setExpectedUpdatedAt(""); setError(""); setMessage(""); }
  function openEdit(area: GrowingArea) { setSelectedId(area.id); setMode("edit"); setDraft(draftFrom(area)); setExpectedUpdatedAt(area.updatedAt); setError(""); setMessage(""); }
  function chooseCategory(id: string) { const first = agricultureRegistry.types.find((item) => item.categoryId === id && !item.deprecated); chooseType(first?.id ?? ""); }
  function chooseType(id: string) {
    const next = agricultureRegistry.typeById.get(id), attributes: Record<string, unknown> = {};
    if (next) for (const field of visibleFields(next, {})) if (field.default !== undefined) attributes[field.id] = field.default;
    setDraft((current) => ({ ...current, typeId: id, shape: next?.supportedShapes[0] ?? "rectangle", dimensions: {}, attributes }));
  }
  function setDimension(id: string, value: string, unit = draft.dimensions[id]?.unit ?? defaultDimensionUnit(id)) {
    const numeric = Number(value);
    setDraft((current) => ({ ...current, dimensions: { ...current.dimensions, [id]: measurement(Number.isFinite(numeric) ? numeric : 0, unit, dimensionKind(id)) } }));
  }
  function setField(field: FieldDefinition, value: unknown) { setDraft((current) => ({ ...current, attributes: { ...current.attributes, [field.id]: value } })); }

  function submit(event: FormEvent) {
    event.preventDefault(); setError(""); setMessage("");
    const result = mode === "edit" && editing
      ? updateGrowingArea(editing.id, draft, expectedUpdatedAt)
      : createGrowingArea(draft);
    if (!result.ok) { setError(result.errors?.map((item) => item.message).join(" ") || result.message); return; }
    const id = result.area?.id;
    refresh(id); setMode(null); setMessage(mode === "edit" ? "Growing area updated. Stable identity and history were preserved." : "Growing area created.");
  }

  function openRemove(area: GrowingArea) {
    setRemoveTarget(area); setDependencies(inspectGrowingAreaDependencies(area.id)); setReassignTo(""); setError(""); setMessage("");
  }
  function openCopy(area: GrowingArea) { setCopyTarget(area); setCopyName(""); setError(""); setMessage(""); }
  function submitCopy(event: FormEvent) {
    event.preventDefault(); if (!copyTarget) return;
    const result = copyGrowingArea(copyTarget.id, copyName);
    if (!result.ok) { setError(result.errors?.map((item) => item.message).join(" ") || result.message); return; }
    refresh(result.area?.id); setCopyTarget(null); setCopyName(""); setMessage(`${copyTarget.name} copied as ${result.area?.name}.`);
  }
  function archive(area: GrowingArea) {
    const result = archiveGrowingArea(area.id);
    if (!result.ok) setError(result.message); else { refresh(area.id); setRemoveTarget(null); setMessage(`${area.name} archived. Historical records were preserved.`); }
  }
  function restore(area: GrowingArea) {
    const result = restoreGrowingArea(area.id);
    if (!result.ok) setError(result.message); else { refresh(area.id); setMessage(`${area.name} restored.`); }
  }
  function deleteUnused(area: GrowingArea) {
    const currentDependencies = inspectGrowingAreaDependencies(area.id);
    const result = permanentlyDeleteGrowingArea(area.id, currentDependencies);
    if (!result.ok) { setDependencies(result.dependencies ?? currentDependencies); setError(result.message); return; }
    refresh(); setRemoveTarget(null); setMessage(`${area.name} permanently deleted because it had no dependent records.`);
  }
  function reassign(area: GrowingArea) {
    const result = reassignGrowingAreaDependencies(area.id, reassignTo);
    if (!result.ok) { setError(result.message); return; }
    const nextDependencies = inspectGrowingAreaDependencies(area.id); setDependencies(nextDependencies);
    setMessage(`${result.moved} eligible future record${result.moved === 1 ? "" : "s"} reassigned; ${result.preserved} protected historical record${result.preserved === 1 ? "" : "s"} preserved.`);
  }
  function updateClimate<K extends keyof ClimateProfile>(key: K, value: ClimateProfile[K]) { const next = { ...climate, [key]: value, overrides: { ...climate.overrides, [key]: value } }; setClimate(next); saveClimateProfile(next); }

  function renderField(field: FieldDefinition) {
    const value = draft.attributes[field.id];
    const required = !draft.userOverrides.detailsLater && Boolean(type?.requiredFields.includes(field.id));
    const heading = <FieldHeading label={field.name} required={required} help={fieldHelp[field.id] ?? `${field.name} adds context used by growing-area planning.`} />;
    if (field.type === "boolean") return <label className="garden-check garden-field" data-field-id={field.id} key={field.id}><input type="checkbox" checked={Boolean(value)} aria-required={required} onChange={(event) => setField(field, event.target.checked)} />{heading}</label>;
    if (field.type === "select") return <label className="garden-field" data-field-id={field.id} key={field.id}>{heading}<select required={required} value={String(value ?? "")} onChange={(event) => setField(field, event.target.value)}><option value="">Choose</option>{fieldOptions(field).map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}</select></label>;
    if (field.type === "multiselect") return <fieldset className="garden-field" data-field-id={field.id} aria-required={required} key={field.id}><legend>{heading}</legend>{fieldOptions(field).map((option) => { const values = Array.isArray(value) ? value as string[] : []; return <label className="garden-check" key={option.id}><input type="checkbox" checked={values.includes(option.id)} onChange={(event) => setField(field, event.target.checked ? [...values, option.id] : values.filter((id) => id !== option.id))} /><span>{option.name}</span></label>; })}</fieldset>;
    if (field.type === "measurement") { const current = value as { value?: number; unit?: string } | undefined; const unit = field.defaultUnit ?? "ft"; return <label className="garden-field" data-field-id={field.id} key={field.id}>{heading}<div className="measurement-input"><input required={required} type="number" min={field.minimum} max={field.maximum} step={field.step ?? .1} value={current?.value ?? ""} onChange={(event) => setField(field, measurement(Number(event.target.value), unit, field.unitKind!))} /><span>{unit}</span></div></label>; }
    if (field.type === "month-range") { const current = (value ?? {}) as { start?: string; end?: string }; return <label className="garden-field" data-field-id={field.id} key={field.id}>{heading}<div className="month-range"><select required={required} value={current.start ?? ""} onChange={(event) => setField(field, { ...current, start: event.target.value })}><option value="">Start</option>{months.map((month) => <option key={month}>{month}</option>)}</select><select required={required} value={current.end ?? ""} onChange={(event) => setField(field, { ...current, end: event.target.value })}><option value="">End</option>{months.map((month) => <option key={month}>{month}</option>)}</select></div></label>; }
    if (field.id === "notes") return <label className="garden-field" data-field-id={field.id} key={field.id}>{heading}<textarea value={String(value ?? "")} onChange={(event) => setField(field, event.target.value)} /></label>;
    return <label className="garden-field" data-field-id={field.id} key={field.id}>{heading}<input required={required} type={field.type === "number" ? "number" : "text"} min={field.minimum} max={field.maximum} step={field.step} value={String(value ?? "")} onChange={(event) => setField(field, field.type === "number" ? Number(event.target.value) : event.target.value)} />{field.suffix && <small>{field.suffix}</small>}</label>;
  }

  useModalSurface(Boolean(mode), () => setMode(null), gardenFormRef);
  useModalSurface(Boolean(copyTarget), () => setCopyTarget(null), copyDialogRef);
  useModalSurface(Boolean(removeTarget), () => setRemoveTarget(null), removeDialogRef);
  useModalSurface(plantingOpen, () => setPlantingOpen(false), plantFormRef, plantTriggerRef);
  useModalSurface(noteOpen, () => setNoteOpen(false), noteFormRef, noteTriggerRef);

  if (showPlantLibrary) return <PlantLibrary onBack={() => setShowPlantLibrary(false)} />;
  const activeAreas = areas.filter((area) => area.status !== "archived");
  const placements = listPlacements().filter((placement) => !placement.archivedAt && placement.status !== "removed" && placement.status !== "failed");
  const growingPlacements = placements.filter((placement) => placement.status === "active" || placement.status === "planned");
  const today = new Date().toISOString().slice(0, 10);
  const comingUp = listGardenPlans().flatMap((plan) => plan.stages.filter((stage) => stage.enabled && stage.selectedDate && !stage.actualDate && stage.selectedDate >= today).map((stage) => ({ plan, stage }))).sort((left, right) => (left.stage.selectedDate ?? "").localeCompare(right.stage.selectedDate ?? "")).slice(0, 2);
  const plantingStatus = (placement: typeof placements[number]) => {
    const plan = listGardenPlans().find((item) => item.id === placement.cropPlanId);
    const harvest = plan?.stages.find((stage) => stage.stageId === "harvest")?.selectedDate;
    if (placement.status === "completed" || placement.status === "moved") return "Resting";
    if (harvest && harvest <= today) return "Pick soon";
    return "Growing";
  };
  function openPlantSheet() {
    const fallback = lastUsedGardenBedId() || selected?.id || activeAreas[0]?.id || "";
    setPlantAreaId(fallback);
    setPlantCropId(agricultureRegistry.crops[0]?.id ?? "");
    setPlantVarietyId("");
    setPlantMethodId("");
    setPlantQuantity("1");
    setPlantSpacing("");
    setPlantScope("whole-area");
    setPlantPlacementLabel("");
    setPlantDate("");
    setPlantCompanions([]);
    setPlantFollowOn("open");
    setPlantCoverCropId(agricultureRegistry.coverCrops[0]?.id ?? "");
    setPlantError("");
    setPlantingOpen(true);
  }
  function savePlanting() {
    const result = plantSomething({ cropId: plantCropId, areaId: plantAreaId, varietyId: plantVarietyId, propagationMethodId: plantMethodId, quantity: Number(plantQuantity), spacing: plantSpacing, scope: plantScope, placementLabel: plantPlacementLabel, plantDate: plantDate, companionCropIds: plantCompanions, followOn: plantFollowOn, coverCropId: plantCoverCropId });
    if (!result.ok) { setPlantError(result.error); return; }
    setPlantingOpen(false);
    setRecordsTick((value) => value + 1);
    setMessage(`${cropDisplayName(plantCropId)} planted in ${result.area.name}. Review dates from the planting if you want to change them.`);
  }
  function openPlantingReview(placement: { growingAreaId: string; cropPlanId: string | null }) {
    if (placement.cropPlanId) sessionStorage.setItem("hearthland.open-garden-plan", placement.cropPlanId);
    setSelectedId(placement.growingAreaId);
    if (planningDisclosureRef.current) planningDisclosureRef.current.open = true;
    if (placement.cropPlanId) window.dispatchEvent(new CustomEvent("hearthland-open-garden-plan", { detail: { planId: placement.cropPlanId } }));
  }
  function openNoteSheet(placementId?: string) {
    setNotePlacementId(placementId || growingPlacements[0]?.id || "");
    setNoteText("");
    setNotePhoto("");
    setNoteHarvest("");
    setNotePest("");
    setNoteDate(today);
    setNoteError("");
    setNoteOpen(true);
  }
  function saveNote() {
    const result = logGardenNote({ placementId: notePlacementId, note: noteText, photoName: notePhoto, harvestAmount: noteHarvest, pestProblem: notePest, date: noteDate });
    if (!result.ok) { setNoteError(result.error); return; }
    setNoteOpen(false);
    setRecordsTick((value) => value + 1);
    setMessage("Garden note saved.");
  }
  void recordsTick;
  return <div className="garden-page calm-module" data-feedback-id="page.garden.root">
    <section className="page-title" data-feedback-id="page.garden.title"><div><span className="eyebrow">GARDEN</span><h1>Garden</h1><p className="calm-summary">{growingPlacements.length} planting{growingPlacements.length === 1 ? "" : "s"} growing · {activeAreas.length} bed{activeAreas.length === 1 ? "" : "s"}</p></div><div className="calm-actions"><button ref={plantTriggerRef} type="button" className="calm-primary" onClick={openPlantSheet}>Plant something</button><button ref={noteTriggerRef} type="button" className="calm-secondary" onClick={() => openNoteSheet()}>Log note</button></div></section>
    {message && <p className="garden-notice" role="status" data-feedback-id="garden.success-state">{message}</p>}
    {error && <p className="form-error garden-page-error" role="alert" data-feedback-id="page.garden.error-state">{error}</p>}
    <div className="calm-pills" role="group" aria-label="Garden views">
      <button type="button" aria-pressed={gardenFilter === "growing"} onClick={() => setGardenFilter("growing")}>Growing</button>
      <button type="button" aria-pressed={gardenFilter === "coming"} onClick={() => setGardenFilter("coming")}>Coming up</button>
      <button type="button" aria-pressed={gardenFilter === "beds"} onClick={() => setGardenFilter("beds")}>Beds</button>
    </div>
    {(gardenFilter === "growing" || gardenFilter === "beds") && <section className="calm-section"><h2>What&apos;s growing</h2>
      <div className="calm-list">{growingPlacements.length ? growingPlacements.map((placement) => {
        const area = areas.find((item) => item.id === placement.growingAreaId);
        return <button type="button" className="calm-row" key={placement.id} aria-label={`Review ${cropDisplayName(placement.cropId)} planting`} onClick={() => openPlantingReview(placement)}>
          <span className="calm-icon"><Sprout /></span>
          <span><b>{cropDisplayName(placement.cropId)}</b><small>{area?.name ?? "Bed"} · {placement.scopeLabel || "whole bed"}</small></span>
          <span className="calm-status">{plantingStatus(placement)}</span>
        </button>;
      }) : <p className="calm-empty">Nothing is growing yet. Plant something to start the list.</p>}</div>
    </section>}
    {(gardenFilter === "coming" || gardenFilter === "growing") && <section className="calm-section"><h2>Coming up</h2>
      <div className="calm-list">{comingUp.length ? comingUp.map(({ plan, stage }) => <article className="calm-row" key={stage.id}><span className="calm-icon"><Sprout /></span><span><b>{stage.label}</b><small>{cropDisplayName(plan.cropId)} · {stage.selectedDate}</small></span><span className="calm-status">Soon</span></article>) : <p className="calm-empty">No garden tasks are coming up.</p>}</div>
    </section>}
    {gardenFilter === "beds" && <section className="calm-section"><h2>Beds</h2><div className="calm-list">{activeAreas.map((area) => <button type="button" className="calm-row" key={area.id} onClick={() => setSelectedId(area.id)}><span className="calm-icon"><Sprout /></span><span><b>{area.name}</b><small>{agricultureRegistry.typeById.get(area.typeId)?.name ?? "Bed"}</small></span><span className="calm-status">{area.status}</span></button>)}</div></section>}
    {plantingOpen && createPortal(<div className="modal-backdrop garden-modal-backdrop" onMouseDown={() => setPlantingOpen(false)}><form ref={plantFormRef} className="garden-modal calm-sheet" role="dialog" tabIndex={-1} aria-modal="true" aria-labelledby="garden-plant-title" onSubmit={(event) => { event.preventDefault(); savePlanting(); }} onMouseDown={(event) => event.stopPropagation()}><button type="button" className={controlClass("icon") + " modal-close"} aria-label="Close plant sheet" onClick={() => setPlantingOpen(false)}><X /></button><h2 id="garden-plant-title">Plant something</h2>
      <div className="calm-sheet-fields">
        <label>What are you planting?<select value={plantCropId} onChange={(event) => { setPlantCropId(event.target.value); setPlantVarietyId(""); setPlantMethodId(""); }}>{agricultureRegistry.crops.map((crop) => <option value={crop.id} key={crop.id}>{crop.name}</option>)}</select></label>
        <label>Where?<select value={plantAreaId} onChange={(event) => setPlantAreaId(event.target.value)}><option value="">Choose a bed</option>{activeAreas.map((area) => <option value={area.id} key={area.id}>{area.name}</option>)}</select></label>
        <details><summary>More details</summary><div className="calm-sheet-fields">
          <label>Variety<select value={plantVarietyId} onChange={(event) => setPlantVarietyId(event.target.value)}><option value="">Unspecified variety</option>{agricultureRegistry.varieties.filter((item) => item.plantId === plantCropId).map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}</select></label>
          <label>Propagation<select value={plantMethodId} onChange={(event) => setPlantMethodId(event.target.value)}><option value="">Crop default</option>{agricultureRegistry.propagationMethods.filter((item) => (agricultureRegistry.cropById.get(plantCropId)?.propagationMethodIds ?? []).includes(item.id)).map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}</select></label>
          <label>Quantity<input type="number" min="1" value={plantQuantity} onChange={(event) => setPlantQuantity(event.target.value)} /></label>
          <label>Spacing<input value={plantSpacing} onChange={(event) => setPlantSpacing(event.target.value)} /></label>
          <label>Placement<select value={plantScope} onChange={(event) => setPlantScope(event.target.value as PlacementScope)}><option value="whole-area">Whole bed</option><option value="row">Row</option><option value="section">Section</option><option value="point">Map point</option><option value="subdivision">Named subdivision</option></select></label>
          <label>Location label<input value={plantPlacementLabel} onChange={(event) => setPlantPlacementLabel(event.target.value)} placeholder="Whole bed unless you name a row or section" /></label>
          <label>Planting date<input type="date" value={plantDate} onChange={(event) => setPlantDate(event.target.value)} /></label>
          <fieldset><legend>Companions</legend>{agricultureRegistry.crops.filter((item) => item.id !== plantCropId && ["marigold", "basil"].includes(item.id)).map((item) => <label key={item.id}><input type="checkbox" checked={plantCompanions.includes(item.id)} onChange={() => setPlantCompanions((current) => current.includes(item.id) ? current.filter((id) => id !== item.id) : [...current, item.id])} /> {item.name}</label>)}</fieldset>
          <label>Follow-on<select value={plantFollowOn} onChange={(event) => setPlantFollowOn(event.target.value as "open" | "immediate")}><option value="open">Leave the bed open</option><option value="immediate">Plant a cover crop after harvest</option></select></label>
          {plantFollowOn === "immediate" && <label>Cover crop<select value={plantCoverCropId} onChange={(event) => setPlantCoverCropId(event.target.value)}>{agricultureRegistry.coverCrops.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}</select></label>}
        </div></details>
      </div>
      {plantError && <p className="form-error" role="alert">{plantError}</p>}
      <div className="modal-actions"><button type="button" className="calm-secondary" onClick={() => setPlantingOpen(false)}>Cancel</button><button className="calm-primary primary" disabled={!plantCropId || !plantAreaId}>Save</button></div>
    </form></div>, document.body)}
    {noteOpen && createPortal(<div className="modal-backdrop garden-modal-backdrop" onMouseDown={() => setNoteOpen(false)}><form ref={noteFormRef} className="garden-modal calm-sheet" role="dialog" tabIndex={-1} aria-modal="true" aria-labelledby="garden-note-title" onSubmit={(event) => { event.preventDefault(); saveNote(); }} onMouseDown={(event) => event.stopPropagation()}><button type="button" className={controlClass("icon") + " modal-close"} aria-label="Close note sheet" onClick={() => setNoteOpen(false)}><X /></button><h2 id="garden-note-title">Log note</h2>
      <div className="calm-sheet-fields">
        <label>Which planting?<select value={notePlacementId} onChange={(event) => setNotePlacementId(event.target.value)}><option value="">Choose a planting</option>{growingPlacements.map((placement) => <option value={placement.id} key={placement.id}>{cropDisplayName(placement.cropId)} · {areas.find((area) => area.id === placement.growingAreaId)?.name ?? "Bed"}</option>)}</select></label>
        <label>Note<textarea value={noteText} onChange={(event) => setNoteText(event.target.value)} /></label>
        <label>Photo<input type="file" accept="image/*" onChange={(event) => setNotePhoto(event.target.files?.[0]?.name ?? "")} /></label>
        <details><summary>More details</summary><div className="calm-sheet-fields">
          <label>Harvest amount<input value={noteHarvest} onChange={(event) => setNoteHarvest(event.target.value)} /></label>
          <label>Pest or problem seen<input value={notePest} onChange={(event) => setNotePest(event.target.value)} /></label>
          <label>Date<input type="date" value={noteDate} onChange={(event) => setNoteDate(event.target.value)} /></label>
        </div></details>
      </div>
      {noteError && <p className="form-error" role="alert">{noteError}</p>}
      <div className="modal-actions"><button type="button" className="calm-secondary" onClick={() => setNoteOpen(false)}>Cancel</button><button className="calm-primary primary">Save</button></div>
    </form></div>, document.body)}
    <details ref={planningDisclosureRef} className="calm-disclosure">
      <summary>Beds, seasons &amp; planning<small>Beds, frost dates, crop timing, pests</small></summary>
      <div className="module-page-actions"><button className={controlClass("secondary")} onClick={() => setShowPlantLibrary(true)}><Leaf />Plant library</button><a className="module-settings-link" href="#garden/settings">Garden settings</a><button aria-label="Add growing area" className={controlClass("primary")} onClick={openCreate} data-feedback-id="page.garden.primary-action"><CirclePlus />Add growing area</button></div>
    <section className="climate-strip"><Sprout /><div><b>Climate planning profile</b><small>{climate.climateFramework.label} · {climate.hemisphere} hemisphere · zone {climate.hardinessZone || "not set"} · {climate.medianGrowingSeasonDays ?? "Unknown"} estimated frost-free days</small></div><label><FieldHeading label="Planning season" required help={fieldHelp["planning-season"]} /><select title={planningSeasons.length === 4 ? "This growing environment supports year-round seasonal planning." : "This growing environment uses frost-anchored spring and fall planning windows."} value={effectiveScheduleSeason} onChange={(event) => setScheduleSeason(event.target.value as PlanningSeason)}>{planningSeasons.map((season) => <option value={season} key={season}>{season[0].toUpperCase() + season.slice(1)}</option>)}</select></label><label><FieldHeading label="Last spring frost" required={false} help={fieldHelp["last-spring-frost"]} /><input type="date" value={climate.averageLastSpringFrost} onChange={(event) => updateClimate("averageLastSpringFrost", event.target.value)} /></label><label><FieldHeading label="First fall frost" required={false} help={fieldHelp["first-fall-frost"]} /><input type="date" value={climate.averageFirstFallFrost} onChange={(event) => updateClimate("averageFirstFallFrost", event.target.value)} /></label></section>
    <div className="garden-layout">
      <section className="area-list" data-feedback-id="garden.area-list"><div className="garden-panel-head"><div><h2>Your growing areas</h2><p>{visibleAreas.length} shown · {areas.length} total</p></div><label className="garden-check archive-toggle"><input type="checkbox" checked={showArchived} onChange={(event) => setShowArchived(event.target.checked)} /><span>Show archived</span></label></div>
        {visibleAreas.length ? visibleAreas.map((area) => { const areaType = agricultureRegistry.typeById.get(area.typeId); return <div className={selected?.id === area.id ? "area-row selected" : "area-row"} key={area.id}><button className="area-select" onClick={() => setSelectedId(area.id)} data-feedback-id="garden.area-card" data-entity-type="growing-area" data-demo-record-id={area.id.startsWith("demo-") ? area.id : undefined}><span><Leaf /></span><div><b>{area.name}</b><small>{areaType?.name ?? "Unavailable type"}{areaType ? ` · ${calculateGrowingArea(areaType, area.dimensions, area.quantity).summary}` : ""}</small></div><i className={`area-status ${area.status}`}>{area.status}</i></button><button className={controlClass("icon") + " area-row-remove"} aria-label={`Remove ${area.name}`} title={`Remove or archive ${area.name}`} onClick={() => { setSelectedId(area.id); openRemove(area); }} data-feedback-id="garden.area-row-remove"><Trash2 /></button></div>; }) : areas.length===0?<OperationalState kind="setup" icon={<Leaf/>} title="Add your first growing area" detail="Use the Add growing area action above to start with one place you tend. Climate details and optional planning information can be added later."/>:<OperationalState kind="filtered" icon={<Leaf/>} title="No growing areas match this view" detail="Archived areas are kept safely; include them to review or restore a past growing area." action={{label:"Show archived",onClick:()=>setShowArchived(true)}}/>}
      </section>
      <section className="recommendation-panel" data-feedback-id="garden.area-detail"><div className="garden-panel-head"><div><h2>{selected?.name ?? "Growing-area details"}</h2><p>{selected?.description || "Select an area to see its configuration and dependencies."}</p></div>{selected && <div className="area-actions">{selected.status === "archived" ? <button className={controlClass("secondary")} onClick={() => restore(selected)} data-feedback-id="garden.area-restore"><RefreshCcw />Restore</button> : <button className={controlClass("secondary")} onClick={() => openEdit(selected)} data-feedback-id="garden.area-edit"><Pencil />Edit</button>}<button className={controlClass("secondary")} onClick={() => openCopy(selected)} data-feedback-id="garden.area-copy"><Copy />Copy</button><button className={controlClass("secondary")} onClick={() => openRemove(selected)} data-feedback-id="garden.area-remove"><Trash2 />Remove</button></div>}</div>
        {selected && selectedType ? <><GardenPlanningPanel area={selected} climate={climate} season={effectiveScheduleSeason} /><details className="recommendation-catalog"><summary>Browse crop guidance ({recommendations.length})</summary><div className="crop-grid" data-feedback-id="garden.recommendations">{recommendations.slice(0, 6).map((result) => { const crop = agricultureRegistry.cropById.get(result.cropId)!; const nextOperations = result.timing.operations.filter((item) => item.effectiveWindow).slice(0, 3); return <article key={result.cropId} className={`crop-result ${result.suitabilityTier}`}><div><b>{crop.name}</b><small>{crop.lifecycle} · evidence {result.completeness >= .8 ? "substantial" : result.completeness >= .5 ? "partial" : "limited"}</small></div><span>{result.tierName}</span><p>{result.phrase}. {result.explanations[0] ?? "Add inputs to improve this recommendation."}</p><dl className="timing-summary" data-feedback-id="garden.timing">{nextOperations.map((item) => <div key={item.id}><dt>{item.label}</dt><dd>{formatTimingWindow(item.effectiveWindow)}</dd></div>)}</dl><div className="dimension-summary" aria-label="Recommendation dimensions"><span>Climate: {result.dimensions.climateSuitability.status}</span><span>Timing: {result.dimensions.currentSeasonTiming.status}</span><span>Method: {result.dimensions.growingMethodFit.status}</span><span>Capacity: {result.dimensions.areaCapacity.status}</span><span>Intervention: {result.dimensions.interventionFeasibility.status}</span></div>{result.warnings.length > 0 && <em>{result.warnings.length} warning{result.warnings.length === 1 ? "" : "s"}: {result.warnings[0]}</em>}</article>; })}</div></details></> : <div className="garden-empty"><Sprout /><p>Select a configured growing area.</p></div>}
      </section>
    </div>
    <section className="garden-catalog" data-feedback-id="garden.catalog"><div className="garden-panel-head"><div><h2>Versioned Garden catalog</h2><p>Dataset {agricultureRegistry.datasetVersion}; stable IDs are used instead of display names.</p></div><span>{agricultureRegistry.plants.length} plants · {agricultureRegistry.varieties.length} varieties · {agricultureRegistry.coverCrops.length} cover crops</span></div><div className="catalog-summary">{(["produce", "fruit", "herb-spice", "flower", "perennial"] as const).map((category) => <article key={category}><b>{category.replace("-", " / ")}</b><small>{agricultureRegistry.plants.filter((plant) => plant.catalogCategory === category).map((plant) => plant.name).join(", ") || "Catalog ready for local additions"}</small></article>)}</div></section>
    </details>

    {mode && createPortal(<div className="modal-backdrop garden-modal-backdrop" onMouseDown={() => setMode(null)}><form ref={gardenFormRef} role="dialog" tabIndex={-1} aria-modal="true" aria-labelledby="garden-form-title" className="garden-modal" onSubmit={submit} onMouseDown={(event) => event.stopPropagation()} data-feedback-id="garden.form" data-demo-modal="growing-area-form"><button type="button" className={controlClass("icon") + " modal-close"} aria-label="Close growing-area form" onClick={() => setMode(null)}><X /></button><span className="eyebrow">Stable planting-area record</span><h2 id="garden-form-title">{mode === "edit" ? `Edit ${editing?.name}` : "Add a growing area"}</h2>
      <section className="form-section environment-section">
        <div className="form-section-head"><div className="form-section-title"><span className="form-section-number">1</span><div><h3>Growing environment</h3><p>Choose the category first, then the physical growing setup.</p></div></div><div className="requirement-key"><em className="requirement required">Required</em></div></div>
        <div className="setup-step"><div className="section-help"><b>Category</b><HelpTip label="Growing category">Categories group similar growing setups and narrow the environments shown next.</HelpTip></div><div className="category-choices">{agricultureRegistry.categories.map((category) => { const ChoiceIcon = categoryIcons[category.id] ?? Sprout; const selectedCategory = categoryId === category.id; return <div className={selectedCategory ? "choice-card selected" : "choice-card"} key={category.id}><button type="button" className="choice-select" aria-pressed={selectedCategory} onClick={() => chooseCategory(category.id)}><ChoiceIcon aria-hidden="true" /><span>{category.name}</span>{selectedCategory && <Check className="choice-check" aria-hidden="true" />}</button><HelpTip label={category.name}>{category.description} Choosing this category narrows the available growing environments.</HelpTip></div>; })}</div></div>
        <div className="setup-step"><div className="section-help"><b>Environment</b><HelpTip label="Growing environment">The environment defines required measurements, available conditions, capacity calculations, and crop-fit assumptions.</HelpTip></div><div className="type-choices">{availableTypes.map((item) => { const ChoiceIcon = typeIcons[item.id] ?? categoryIcons[item.categoryId] ?? Sprout; const selectedEnvironment = draft.typeId === item.id; const category = agricultureRegistry.categoryById.get(item.categoryId); return <div className={selectedEnvironment ? "choice-card selected" : "choice-card"} key={item.id}><button type="button" className="choice-select" aria-pressed={selectedEnvironment} onClick={() => chooseType(item.id)}><ChoiceIcon aria-hidden="true" /><span>{item.name}</span>{selectedEnvironment && <Check className="choice-check" aria-hidden="true" />}</button><HelpTip label={item.name}>{item.description ?? category?.description ?? "A configured growing environment."} This choice controls measurements and recommendation rules.</HelpTip></div>; })}</div></div>
      </section>
      {type && <>
        <section className="form-section details-section"><div className="form-section-head"><div className="form-section-title"><span className="form-section-number">2</span><div><h3>Area details</h3><p>Name this place to start logging work. Add measurements now or when you know them.</p></div></div><div className="requirement-key"><em className="requirement required">Required</em><em className="requirement optional">Optional</em></div></div><div className="garden-form-grid">
          <label className="garden-field"><FieldHeading label="Name" required help={fieldHelp.name} /><input autoFocus value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} required /></label>
          <label className="garden-field"><FieldHeading label="Status" required={false} help={fieldHelp.status} /><select value={draft.status} onChange={(event) => setDraft({ ...draft, status: event.target.value as GrowingAreaStatus })}><option value="active">Active</option><option value="planned">Planned</option><option value="inactive">Inactive</option></select></label>
          <details className="garden-optional-details wide"><summary>Add details (optional)</summary><p>Description, parent area, and tags can be added now or after the growing area is created.</p><label className="garden-field wide"><FieldHeading label="Description" required={false} help={fieldHelp.description} /><textarea value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })} /></label>
          <label className="garden-field"><FieldHeading label="Shape" required help={fieldHelp.shape} />{type.supportedShapes.length > 1 ? <select value={draft.shape} onChange={(event) => setDraft({ ...draft, shape: event.target.value })}>{type.supportedShapes.map((shape) => <option key={shape}>{shape.replace(/(^|-)([a-z])/g, (_, separator: string, letter: string) => `${separator === "-" ? " " : ""}${letter.toUpperCase()}`)}</option>)}</select> : <input value={type.supportedShapes[0]?.replace(/(^|-)([a-z])/g, (_, separator: string, letter: string) => `${separator === "-" ? " " : ""}${letter.toUpperCase()}`) ?? "Defined by environment"} readOnly aria-readonly="true" title="This shape is defined by the selected growing environment." />}</label>
          <label className="garden-field"><FieldHeading label="Parent area" required={false} help={fieldHelp.parent} /><select value={draft.parentAreaId ?? ""} onChange={(event) => setDraft({ ...draft, parentAreaId: event.target.value || null })}><option value="">None</option>{areas.filter((area) => area.id !== editing?.id && area.status !== "archived").map((area) => <option value={area.id} key={area.id}>{area.name}</option>)}</select></label>
          <label className="garden-field"><FieldHeading label="Tags" required={false} help={fieldHelp.tags} /><input value={draft.tags.join(", ")} onChange={(event) => setDraft({ ...draft, tags: event.target.value.split(",").map((item) => item.trim()).filter(Boolean) })} placeholder="kitchen, pollinator" /></label>
          </details><label className="garden-check wide"><input type="checkbox" checked={draft.userOverrides.detailsLater === true} onChange={(event) => setDraft({ ...draft, userOverrides: { ...draft.userOverrides, detailsLater: event.target.checked } })} /><span>Add measurements and growing conditions later. Capacity and recommendations will be incomplete until these are recorded.</span></label>{!draft.userOverrides.detailsLater && type.requiredDimensions.map((id) => <label className="garden-field" key={id}><FieldHeading label={dimensionLabels[id] ?? id} required help={fieldHelp[id] ?? "This measurement is required for area and capacity calculations."} /><div className="measurement-input"><input required type="number" min="0" step="0.1" value={draft.dimensions[id]?.value ?? ""} onChange={(event) => setDimension(id, event.target.value)} /><span>{draft.dimensions[id]?.unit ?? defaultDimensionUnit(id)}</span></div></label>)}
        </div>{calculation && !draft.userOverrides.detailsLater && <div className="calculation-card"><Ruler /><span><b>Calculated capacity</b><span className="calculation-values">{calculation.summary}</span></span></div>}<GardenLocationPicker value={draft.location ?? null} mapLocationId={draft.mapLocationId} onChange={(location, mapLocationId) => setDraft((current) => ({ ...current, location, mapLocationId }))} /></section>
        {!draft.userOverrides.detailsLater && <div className="advanced-fields"><div className="form-section-head"><div className="form-section-title"><span className="form-section-number">3</span><div><h3>Growing conditions and capabilities</h3><p>Required conditions are needed for this environment. Optional details make recommendations more specific.</p></div></div><div className="requirement-key"><em className="requirement required">Required</em><em className="requirement optional">Optional</em></div></div><div className="garden-form-grid">{visibleFields(type, draft.attributes).map(renderField)}</div></div>}
      </>}
      {editPreview && editPreview.changedFields.length > 0 && <div className="change-preview" data-feedback-id="garden.change-preview"><b>Material-change preview</b><p>{editPreview.changedFields.join(", ")} will change. {editPreview.futureRecordsAffected} eligible future record(s) may need recalculation; {editPreview.completedHistoryPreserved} protected historical record(s) remain unchanged. Explicit overrides are preserved.</p></div>}
      {error && <p className="form-error" role="alert" data-feedback-id="garden.form-error">{error}</p>}<div className="modal-actions"><button className={controlClass("secondary")} type="button" onClick={() => setMode(null)}>Cancel</button><button className={controlClass("primary")} disabled={!type}><CalendarRange />{mode === "edit" ? "Save changes" : "Save growing area"}</button></div>
    </form></div>, document.body)}

    {copyTarget && createPortal(<div className="modal-backdrop garden-modal-backdrop" onMouseDown={() => setCopyTarget(null)}><form ref={copyDialogRef} role="dialog" tabIndex={-1} aria-modal="true" aria-labelledby="garden-copy-title" className="garden-modal copy-dialog" onSubmit={submitCopy} onMouseDown={(event) => event.stopPropagation()} data-feedback-id="garden.copy-dialog"><button type="button" className={controlClass("icon") + " modal-close"} aria-label="Close copy dialog" onClick={() => setCopyTarget(null)}><X /></button><span className="eyebrow">Copy growing-area configuration</span><h2 id="garden-copy-title">Copy {copyTarget.name}</h2><p>Dimensions, conditions, and map location will be copied into a separate growing-area record.</p><label><FieldHeading label="New growing-area name" required help={fieldHelp["copy-name"]} /><input autoFocus required value={copyName} onChange={(event) => { setCopyName(event.target.value); setError(""); }} placeholder="Required" /></label>{error && <p className="form-error" role="alert">{error}</p>}<div className="modal-actions"><button className={controlClass("secondary")} type="button" onClick={() => setCopyTarget(null)}>Cancel</button><button className={controlClass("primary")} disabled={!copyName.trim()}><Copy />Create copy</button></div></form></div>, document.body)}

    {removeTarget && createPortal(<div className="modal-backdrop garden-modal-backdrop" onMouseDown={() => setRemoveTarget(null)}><section ref={removeDialogRef} role="dialog" tabIndex={-1} aria-modal="true" aria-labelledby="garden-remove-title" className="garden-modal dependency-dialog" onMouseDown={(event) => event.stopPropagation()} data-feedback-id="garden.dependency-dialog" data-demo-modal="growing-area-remove"><button className={controlClass("icon") + " modal-close"} aria-label="Close remove dialog" onClick={() => setRemoveTarget(null)}><X /></button><span className="eyebrow">Safe lifecycle review</span><h2 id="garden-remove-title">Remove {removeTarget.name}?</h2><p>{dependencies.length ? `${removeTarget.name} has dependent records. Permanent deletion is disabled so history cannot be orphaned.` : `${removeTarget.name} has no dependent records and may be permanently deleted after confirmation.`}</p>
      <div className="dependency-summary">{dependencies.length ? dependencies.map((item) => <article key={`${item.kind}:${item.id}`}><div><b>{item.kind}: {item.label}</b><small>{item.protected ? "Protected history — preserved" : item.reassignable ? "Eligible future record — may be reassigned" : "Reference — preserved"}</small></div><span>{item.protected ? "Protected" : "Future"}</span></article>) : <div className="garden-empty"><Check /><p>No dependent records found.</p></div>}</div>
      {dependencies.some((item) => item.reassignable) && <div className="reassign-controls"><label><FieldHeading label="Move eligible future records to" required help={fieldHelp.reassignment} /><select value={reassignTo} onChange={(event) => setReassignTo(event.target.value)}><option value="">Choose compatible area</option>{compatibleReassignmentTargets(removeTarget, areas).map((area) => <option value={area.id} key={area.id}>{area.name}</option>)}</select></label><button className={controlClass("secondary")} disabled={!reassignTo} onClick={() => reassign(removeTarget)}>Previewed reassignment</button></div>}
      {error && <p className="form-error" role="alert">{error}</p>}<div className="modal-actions"><button className={controlClass("secondary")} onClick={() => setRemoveTarget(null)}>Cancel</button>{removeTarget.status !== "archived" && <button className={controlClass("secondary")} aria-label={`Archive ${removeTarget.name}`} onClick={() => archive(removeTarget)}><Archive />Archive</button>}<button className={controlClass("destructive")} aria-label={`Delete ${removeTarget.name} permanently`} disabled={dependencies.length > 0} title={dependencies.length ? "Dependent records prevent permanent deletion." : ""} onClick={() => deleteUnused(removeTarget)} data-feedback-id="garden.area-delete"><Trash2 />Delete permanently</button></div>
    </section></div>, document.body)}
  </div>;
}
