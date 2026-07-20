import { useMemo, useState, type FormEvent } from "react";
import { Archive, CalendarRange, Check, CirclePlus, Leaf, Pencil, RefreshCcw, Ruler, Sprout, Trash2, X } from "lucide-react";
import { agricultureRegistry, fieldOptions, visibleFields, type FieldDefinition } from "./agricultureConfig";
import { calculateGrowingArea, defaultDimensionUnit, dimensionKind, measurement, type DimensionMap } from "./agricultureMeasurements";
import { deriveClimateProfile, saveClimateProfile, type ClimateProfile } from "./climateProfile";
import { compatibleReassignmentTargets, inspectGrowingAreaDependencies, reassignGrowingAreaDependencies } from "./growingAreaLifecycle";
import {
  archiveGrowingArea,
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
import { recommendCrops } from "./suitabilityEngine";
import { activeFarmContextId } from "./contextModel";
import "./garden.css";
import "./gardenPhase1.css";

const dimensionLabels: Record<string, string> = { length: "Length", width: "Width", height: "Height", depth: "Soil depth", containerVolume: "Container capacity", siteCount: "Growing sites", levelCount: "Rack levels" };
const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const formatTimingWindow = (value: { start: string; end: string } | null) => !value ? "Unknown" : value.start === value.end ? value.start : `${value.start} – ${value.end}`;

function emptyDraft(): GrowingAreaDraft {
  return { homesteadId: activeFarmContextId(), name: "", description: "", typeId: "", status: "active", shape: "rectangle", dimensions: {}, quantity: 1, capacity: null, parentAreaId: null, mapLocationId: null, attributes: {}, tags: [], userOverrides: {} };
}

function draftFrom(area: GrowingArea): GrowingAreaDraft {
  return { homesteadId: area.homesteadId, name: area.name, description: area.description, typeId: area.typeId, status: area.status, shape: area.shape, dimensions: area.dimensions, quantity: area.quantity, capacity: area.capacity, parentAreaId: area.parentAreaId, mapLocationId: area.mapLocationId, attributes: area.attributes, tags: area.tags, userOverrides: area.userOverrides };
}

export function GardenPage() {
  const [areas, setAreas] = useState(() => loadGrowingAreas({ includeArchived: true }));
  const [climate, setClimate] = useState(deriveClimateProfile);
  const [selectedId, setSelectedId] = useState(() => areas[0]?.id ?? "");
  const [showArchived, setShowArchived] = useState(false);
  const [scheduleSeason, setScheduleSeason] = useState<"spring" | "fall">("spring");
  const [mode, setMode] = useState<"create" | "edit" | null>(null);
  const [draft, setDraft] = useState<GrowingAreaDraft>(emptyDraft);
  const [expectedUpdatedAt, setExpectedUpdatedAt] = useState("");
  const [removeTarget, setRemoveTarget] = useState<GrowingArea | null>(null);
  const [dependencies, setDependencies] = useState<GrowingAreaDependency[]>([]);
  const [reassignTo, setReassignTo] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const visibleAreas = areas.filter((area) => showArchived || area.status !== "archived");
  const selected = areas.find((area) => area.id === selectedId) ?? visibleAreas[0] ?? null;
  const selectedType = selected ? agricultureRegistry.typeById.get(selected.typeId) : undefined;
  const selectedDependencies = useMemo(() => selected ? inspectGrowingAreaDependencies(selected.id) : [], [selected, areas]);
  const recommendations = useMemo(() => selected && selectedType ? recommendCrops(selected, climate, scheduleSeason) : [], [selected, selectedType, climate, scheduleSeason]);
  const type = agricultureRegistry.typeById.get(draft.typeId);
  const categoryId = type?.categoryId ?? agricultureRegistry.categories[0]?.id ?? "";
  const availableTypes = agricultureRegistry.types.filter((item) => item.categoryId === categoryId && !item.deprecated);
  const calculation = type ? calculateGrowingArea(type, draft.dimensions, draft.quantity) : null;
  const editing = mode === "edit" ? areas.find((area) => area.id === selectedId) ?? null : null;
  const editPreview = editing ? materialChangePreview(editing, draft, inspectGrowingAreaDependencies(editing.id)) : null;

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
    if (field.type === "boolean") return <label className="garden-check" key={field.id}><input type="checkbox" checked={Boolean(value)} onChange={(event) => setField(field, event.target.checked)} /><span>{field.name}</span></label>;
    if (field.type === "select") return <label key={field.id}>{field.name}<select value={String(value ?? "")} onChange={(event) => setField(field, event.target.value)}><option value="">Choose</option>{fieldOptions(field).map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}</select></label>;
    if (field.type === "multiselect") return <fieldset key={field.id}><legend>{field.name}</legend>{fieldOptions(field).map((option) => { const values = Array.isArray(value) ? value as string[] : []; return <label className="garden-check" key={option.id}><input type="checkbox" checked={values.includes(option.id)} onChange={(event) => setField(field, event.target.checked ? [...values, option.id] : values.filter((id) => id !== option.id))} /><span>{option.name}</span></label>; })}</fieldset>;
    if (field.type === "measurement") { const current = value as { value?: number; unit?: string } | undefined; const unit = field.defaultUnit ?? "ft"; return <label key={field.id}>{field.name}<div className="measurement-input"><input type="number" min={field.minimum} max={field.maximum} step={field.step ?? .1} value={current?.value ?? ""} onChange={(event) => setField(field, measurement(Number(event.target.value), unit, field.unitKind!))} /><span>{unit}</span></div></label>; }
    if (field.type === "month-range") { const current = (value ?? {}) as { start?: string; end?: string }; return <label key={field.id}>{field.name}<div className="month-range"><select value={current.start ?? ""} onChange={(event) => setField(field, { ...current, start: event.target.value })}><option value="">Start</option>{months.map((month) => <option key={month}>{month}</option>)}</select><select value={current.end ?? ""} onChange={(event) => setField(field, { ...current, end: event.target.value })}><option value="">End</option>{months.map((month) => <option key={month}>{month}</option>)}</select></div></label>; }
    return <label key={field.id}>{field.name}<input type={field.type === "number" ? "number" : "text"} min={field.minimum} max={field.maximum} step={field.step} value={String(value ?? "")} onChange={(event) => setField(field, field.type === "number" ? Number(event.target.value) : event.target.value)} />{field.suffix && <small>{field.suffix}</small>}</label>;
  }

  return <div className="garden-page" data-feedback-id="page.garden.root">
    <section className="page-title" data-feedback-id="page.garden.title"><div><span className="eyebrow">Garden module</span><h1>Growing areas</h1><p>Configure stable places to grow, then manage their lifecycle without losing history.</p></div><button className="primary" onClick={openCreate} data-feedback-id="page.garden.primary-action"><CirclePlus />Add growing area</button></section>
    {message && <p className="garden-notice" role="status" data-feedback-id="garden.success-state">{message}</p>}
    {error && <p className="form-error garden-page-error" role="alert" data-feedback-id="page.garden.error-state">{error}</p>}
    <section className="climate-strip"><Sprout /><div><b>Climate planning profile</b><small>{climate.climateFramework.label} · {climate.hemisphere} hemisphere · zone {climate.hardinessZone || "not set"} · {climate.medianGrowingSeasonDays ?? "Unknown"} estimated frost-free days</small></div><label>Planning season<select value={scheduleSeason} onChange={(event) => setScheduleSeason(event.target.value as "spring" | "fall")}><option value="spring">Spring</option><option value="fall">Fall</option></select></label><label>Last spring frost<input type="date" value={climate.averageLastSpringFrost} onChange={(event) => updateClimate("averageLastSpringFrost", event.target.value)} /></label><label>First fall frost<input type="date" value={climate.averageFirstFallFrost} onChange={(event) => updateClimate("averageFirstFallFrost", event.target.value)} /></label></section>
    <div className="garden-layout">
      <section className="area-list" data-feedback-id="garden.area-list"><div className="garden-panel-head"><div><h2>Your growing areas</h2><p>{visibleAreas.length} shown · {areas.length} total</p></div><label className="garden-check archive-toggle"><input type="checkbox" checked={showArchived} onChange={(event) => setShowArchived(event.target.checked)} /><span>Show archived</span></label></div>
        {visibleAreas.length ? visibleAreas.map((area) => { const areaType = agricultureRegistry.typeById.get(area.typeId); return <button className={selected?.id === area.id ? "selected" : ""} key={area.id} onClick={() => setSelectedId(area.id)} data-feedback-id="garden.area-card" data-entity-type="growing-area" data-demo-record-id={area.id.startsWith("demo-") ? area.id : undefined}><span><Leaf /></span><div><b>{area.name}</b><small>{areaType?.name ?? "Unavailable type"}{areaType ? ` · ${calculateGrowingArea(areaType, area.dimensions, area.quantity).summary}` : ""}</small></div><i className={`area-status ${area.status}`}>{area.status}</i></button>; }) : <div className="garden-empty" data-feedback-id="page.garden.empty-state"><Leaf /><h3>No growing areas match this view</h3><p>Add a growing area or include archived records.</p></div>}
      </section>
      <section className="recommendation-panel" data-feedback-id="garden.area-detail"><div className="garden-panel-head"><div><h2>{selected?.name ?? "Growing-area details"}</h2><p>{selected?.description || "Select an area to see its configuration and dependencies."}</p></div>{selected && <div className="area-actions">{selected.status === "archived" ? <button onClick={() => restore(selected)} data-feedback-id="garden.area-restore"><RefreshCcw />Restore</button> : <button onClick={() => openEdit(selected)} data-feedback-id="garden.area-edit"><Pencil />Edit</button>}<button onClick={() => openRemove(selected)} data-feedback-id="garden.area-remove"><Trash2 />Remove</button></div>}</div>
        {selected && selectedType ? <><dl className="area-facts"><div><dt>Stable ID</dt><dd>{selected.id}</dd></div><div><dt>Environment</dt><dd>{selectedType.name}</dd></div><div><dt>Shape</dt><dd>{selected.shape}</dd></div><div><dt>Parent</dt><dd>{areas.find((area) => area.id === selected.parentAreaId)?.name ?? "None"}</dd></div><div><dt>Map location</dt><dd>{selected.mapLocationId || "Not linked"}</dd></div><div><dt>Dependencies</dt><dd>{selectedDependencies.length}</dd></div></dl><div className="crop-grid" data-feedback-id="garden.recommendations">{recommendations.slice(0, 6).map((result) => { const crop = agricultureRegistry.cropById.get(result.cropId)!; const nextOperations = result.timing.operations.filter((item) => item.effectiveWindow).slice(0, 3); return <article key={result.cropId} className={`crop-result ${result.suitabilityTier}`}><div><b>{crop.name}</b><small>{crop.lifecycle} · score {result.overallScore} · {Math.round(result.completeness * 100)}% complete</small></div><span>{result.tierName}</span><p>{result.phrase}. {result.explanations[0] ?? "Add inputs to improve this recommendation."}</p><dl className="timing-summary" data-feedback-id="garden.timing">{nextOperations.map((item) => <div key={item.id}><dt>{item.label}</dt><dd>{formatTimingWindow(item.effectiveWindow)}</dd></div>)}</dl><div className="dimension-summary" aria-label="Recommendation dimensions"><span>Climate: {result.dimensions.climateSuitability.status}</span><span>Timing: {result.dimensions.currentSeasonTiming.status}</span><span>Method: {result.dimensions.growingMethodFit.status}</span><span>Capacity: {result.dimensions.areaCapacity.status}</span><span>Intervention: {result.dimensions.interventionFeasibility.status}</span></div>{result.warnings.length > 0 && <em>{result.warnings.length} warning{result.warnings.length === 1 ? "" : "s"}: {result.warnings[0]}</em>}</article>; })}</div></> : <div className="garden-empty"><Sprout /><p>Select a configured growing area.</p></div>}
      </section>
    </div>
    <section className="garden-catalog" data-feedback-id="garden.catalog"><div className="garden-panel-head"><div><h2>Versioned Garden catalog</h2><p>Dataset {agricultureRegistry.datasetVersion}; stable IDs are used instead of display names.</p></div><span>{agricultureRegistry.plants.length} plants · {agricultureRegistry.varieties.length} varieties · {agricultureRegistry.coverCrops.length} cover crops</span></div><div className="catalog-summary">{(["produce", "fruit", "herb-spice", "flower", "perennial"] as const).map((category) => <article key={category}><b>{category.replace("-", " / ")}</b><small>{agricultureRegistry.plants.filter((plant) => plant.catalogCategory === category).map((plant) => plant.name).join(", ") || "Catalog ready for local additions"}</small></article>)}</div></section>

    {mode && <div className="modal-backdrop garden-modal-backdrop" onMouseDown={() => setMode(null)} onKeyDown={(event) => { if (event.key === "Escape") setMode(null); }}><form role="dialog" aria-modal="true" aria-labelledby="garden-form-title" className="garden-modal" onSubmit={submit} onMouseDown={(event) => event.stopPropagation()} data-feedback-id="garden.form" data-demo-modal="growing-area-form"><button type="button" className="modal-close" aria-label="Close growing-area form" onClick={() => setMode(null)}><X /></button><span className="eyebrow">Stable planting-area record</span><h2 id="garden-form-title">{mode === "edit" ? `Edit ${editing?.name}` : "Add a growing area"}</h2>
      <div className="setup-step"><b>Growing category</b><div className="category-choices">{agricultureRegistry.categories.map((category) => <button type="button" className={categoryId === category.id ? "selected" : ""} onClick={() => chooseCategory(category.id)} key={category.id}>{category.name}</button>)}</div></div>
      <div className="setup-step"><b>Growing environment</b><div className="type-choices">{availableTypes.map((item) => <button type="button" className={draft.typeId === item.id ? "selected" : ""} onClick={() => chooseType(item.id)} key={item.id}>{item.name}{draft.typeId === item.id && <Check />}</button>)}</div></div>
      {type && <><div className="garden-form-grid"><label>Name<input autoFocus value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} required /></label><label>Status<select value={draft.status} onChange={(event) => setDraft({ ...draft, status: event.target.value as GrowingAreaStatus })}><option value="active">Active</option><option value="planned">Planned</option><option value="inactive">Inactive</option></select></label><label className="wide">Description<textarea value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })} /></label><label>Shape<select value={draft.shape} onChange={(event) => setDraft({ ...draft, shape: event.target.value })}>{type.supportedShapes.map((shape) => <option key={shape}>{shape}</option>)}</select></label><label>Parent area<select value={draft.parentAreaId ?? ""} onChange={(event) => setDraft({ ...draft, parentAreaId: event.target.value || null })}><option value="">None</option>{areas.filter((area) => area.id !== editing?.id && area.status !== "archived").map((area) => <option value={area.id} key={area.id}>{area.name}</option>)}</select></label><label>Farm Map/location ID<input value={draft.mapLocationId ?? ""} onChange={(event) => setDraft({ ...draft, mapLocationId: event.target.value || null })} /></label><label>Tags<input value={draft.tags.join(", ")} onChange={(event) => setDraft({ ...draft, tags: event.target.value.split(",").map((item) => item.trim()).filter(Boolean) })} placeholder="kitchen, pollinator" /></label>{type.quantitySupport && <label>Identical units<input type="number" min="1" max="999" value={draft.quantity} onChange={(event) => setDraft({ ...draft, quantity: Math.max(1, Number(event.target.value)) })} /></label>}{type.requiredDimensions.map((id) => <label key={id}>{dimensionLabels[id] ?? id}<div className="measurement-input"><input type="number" min="0" step="0.1" value={draft.dimensions[id]?.value ?? ""} onChange={(event) => setDimension(id, event.target.value)} /><span>{draft.dimensions[id]?.unit ?? defaultDimensionUnit(id)}</span></div></label>)}</div>{calculation && <div className="calculation-card"><Ruler /><span><b>Calculated capacity</b><small>{calculation.summary}</small></span></div>}<div className="advanced-fields"><h3>Growing conditions and capabilities</h3><div className="garden-form-grid">{visibleFields(type, draft.attributes).map(renderField)}</div></div></>}
      {editPreview && editPreview.changedFields.length > 0 && <div className="change-preview" data-feedback-id="garden.change-preview"><b>Material-change preview</b><p>{editPreview.changedFields.join(", ")} will change. {editPreview.futureRecordsAffected} eligible future record(s) may need recalculation; {editPreview.completedHistoryPreserved} protected historical record(s) remain unchanged. Explicit overrides are preserved.</p></div>}
      {error && <p className="form-error" role="alert" data-feedback-id="garden.form-error">{error}</p>}<div className="modal-actions"><button type="button" onClick={() => setMode(null)}>Cancel</button><button className="primary" disabled={!type}><CalendarRange />{mode === "edit" ? "Save changes" : "Save growing area"}</button></div>
    </form></div>}

    {removeTarget && <div className="modal-backdrop garden-modal-backdrop" onMouseDown={() => setRemoveTarget(null)} onKeyDown={(event) => { if (event.key === "Escape") setRemoveTarget(null); }}><section role="dialog" aria-modal="true" aria-labelledby="garden-remove-title" className="garden-modal dependency-dialog" onMouseDown={(event) => event.stopPropagation()} data-feedback-id="garden.dependency-dialog" data-demo-modal="growing-area-remove"><button className="modal-close" aria-label="Close remove dialog" onClick={() => setRemoveTarget(null)}><X /></button><span className="eyebrow">Safe lifecycle review</span><h2 id="garden-remove-title">Remove {removeTarget.name}?</h2><p>{dependencies.length ? `${removeTarget.name} has dependent records. Permanent deletion is disabled so history cannot be orphaned.` : `${removeTarget.name} has no dependent records and may be permanently deleted after confirmation.`}</p>
      <div className="dependency-summary">{dependencies.length ? dependencies.map((item) => <article key={`${item.kind}:${item.id}`}><div><b>{item.kind}: {item.label}</b><small>{item.protected ? "Protected history — preserved" : item.reassignable ? "Eligible future record — may be reassigned" : "Reference — preserved"}</small></div><span>{item.protected ? "Protected" : "Future"}</span></article>) : <div className="garden-empty"><Check /><p>No dependent records found.</p></div>}</div>
      {dependencies.some((item) => item.reassignable) && <div className="reassign-controls"><label>Move eligible future records to<select value={reassignTo} onChange={(event) => setReassignTo(event.target.value)}><option value="">Choose compatible area</option>{compatibleReassignmentTargets(removeTarget, areas).map((area) => <option value={area.id} key={area.id}>{area.name}</option>)}</select></label><button disabled={!reassignTo} onClick={() => reassign(removeTarget)}>Previewed reassignment</button></div>}
      {error && <p className="form-error" role="alert">{error}</p>}<div className="modal-actions"><button onClick={() => setRemoveTarget(null)}>Cancel</button>{removeTarget.status !== "archived" && <button onClick={() => archive(removeTarget)}><Archive />Archive {removeTarget.name}</button>}<button className="danger" disabled={dependencies.length > 0} title={dependencies.length ? "Dependent records prevent permanent deletion." : ""} onClick={() => deleteUnused(removeTarget)} data-feedback-id="garden.area-delete"><Trash2 />Delete {removeTarget.name} permanently</button></div>
    </section></div>}
  </div>;
}
