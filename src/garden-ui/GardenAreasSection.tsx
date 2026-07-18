import { useMemo, useState, type FormEvent } from "react";
import { CalendarRange, Check, CirclePlus, Leaf, Ruler, Sprout, Trash2, X } from "lucide-react";
import { agricultureRegistry, fieldOptions, visibleFields, type FieldDefinition } from "../agricultureConfig";
import { calculateGrowingArea, defaultDimensionUnit, dimensionKind, measurement, type DimensionMap } from "../agricultureMeasurements";
import type { ClimateProfile } from "../climateProfile";
import type { GrowingArea, GrowingAreaStatus } from "../growingAreaStorage";
import { recommendCrops } from "../suitabilityEngine";

const dimensions: Record<string, string> = { length: "Length", width: "Width", height: "Height", depth: "Soil depth", containerVolume: "Container capacity", siteCount: "Growing sites", levelCount: "Rack levels" };
const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function GardenAreasSection({ areas, climate, onAreas, onClimate }: { areas: GrowingArea[]; climate: ClimateProfile; onAreas: (areas: GrowingArea[]) => void; onClimate: <K extends keyof ClimateProfile>(key: K, value: ClimateProfile[K]) => void }) {
  const [adding, setAdding] = useState(false);
  const [selectedId, setSelectedId] = useState(() => areas[0]?.id ?? "");
  const [categoryId, setCategoryId] = useState(agricultureRegistry.categories[0].id);
  const [typeId, setTypeId] = useState("");
  const [name, setName] = useState("");
  const [status, setStatus] = useState<GrowingAreaStatus>("active");
  const [quantity, setQuantity] = useState(1);
  const [size, setSize] = useState<DimensionMap>({});
  const [attributes, setAttributes] = useState<Record<string, unknown>>({});
  const [error, setError] = useState("");
  const availableTypes = agricultureRegistry.types.filter(type => type.categoryId === categoryId && !type.deprecated);
  const type = agricultureRegistry.typeById.get(typeId);
  const selected = areas.find(area => area.id === selectedId) ?? areas[0];
  const calculation = type ? calculateGrowingArea(type, size, quantity) : null;
  const recommendations = useMemo(() => selected ? recommendCrops(selected, climate) : [], [selected, climate]);

  function chooseCategory(id: string) { setCategoryId(id); setTypeId(""); setSize({}); setAttributes({}); }
  function chooseType(id: string) {
    const next = agricultureRegistry.typeById.get(id); setTypeId(id); setSize({});
    const defaults: Record<string, unknown> = {};
    if (next) for (const field of visibleFields(next, {})) if (field.default !== undefined) defaults[field.id] = field.default;
    setAttributes(defaults);
  }
  function setDimension(id: string, value: string, unit = defaultDimensionUnit(id)) {
    const numeric = Number(value); setSize(current => ({ ...current, [id]: measurement(Number.isFinite(numeric) ? numeric : 0, unit, dimensionKind(id)) }));
  }
  function setField(field: FieldDefinition, value: unknown) { setAttributes(current => ({ ...current, [field.id]: value })); }
  function saveArea(event: FormEvent) {
    event.preventDefault();
    if (!type || !name.trim()) { setError("Choose a growing-area type and give it a name."); return; }
    for (const id of type.requiredDimensions) if (!(size[id]?.value > 0)) { setError(`Enter a valid ${dimensions[id]?.toLowerCase() ?? id}.`); return; }
    for (const id of type.requiredFields) if (attributes[id] === undefined || attributes[id] === "") { setError(`Complete ${agricultureRegistry.fieldById.get(id)?.name ?? id}.`); return; }
    const now = new Date().toISOString();
    const area: GrowingArea = { id: crypto.randomUUID(), homesteadId: "local", name: name.trim(), typeId: type.id, configurationSchemaVersion: agricultureRegistry.schemaVersion, status, dimensions: size, quantity: type.quantitySupport ? quantity : 1, attributes, userOverrides: {}, createdAt: now, updatedAt: now };
    onAreas([...areas, area]); setSelectedId(area.id); setAdding(false); setName(""); setTypeId(""); setSize({}); setAttributes({}); setError("");
  }
  function renderField(field: FieldDefinition) {
    const value = attributes[field.id];
    if (field.type === "boolean") return <label className="garden-check" key={field.id}><input type="checkbox" checked={Boolean(value)} onChange={event => setField(field, event.target.checked)} /><span>{field.name}</span></label>;
    if (field.type === "select") return <label key={field.id}>{field.name}<select value={String(value ?? "")} onChange={event => setField(field, event.target.value)}><option value="">Choose</option>{fieldOptions(field).map(option => <option key={option.id} value={option.id}>{option.name}</option>)}</select></label>;
    if (field.type === "multiselect") return <fieldset key={field.id}><legend>{field.name}</legend>{fieldOptions(field).map(option => { const values = Array.isArray(value) ? value as string[] : []; return <label className="garden-check" key={option.id}><input type="checkbox" checked={values.includes(option.id)} onChange={event => setField(field, event.target.checked ? [...values, option.id] : values.filter(id => id !== option.id))} /><span>{option.name}</span></label>; })}</fieldset>;
    if (field.type === "measurement") { const current = value as { value?: number } | undefined; const unit = field.defaultUnit ?? "ft"; return <label key={field.id}>{field.name}<div className="measurement-input"><input type="number" min={field.minimum} max={field.maximum} step={field.step ?? .1} value={current?.value ?? ""} onChange={event => setField(field, measurement(Number(event.target.value), unit, field.unitKind!))} /><span>{unit}</span></div></label>; }
    if (field.type === "month-range") { const current = (value ?? {}) as { start?: string; end?: string }; return <label key={field.id}>{field.name}<div className="month-range"><select value={current.start ?? ""} onChange={event => setField(field, { ...current, start: event.target.value })}><option value="">Start</option>{months.map(month => <option key={month}>{month}</option>)}</select><select value={current.end ?? ""} onChange={event => setField(field, { ...current, end: event.target.value })}><option value="">End</option>{months.map(month => <option key={month}>{month}</option>)}</select></div></label>; }
    return <label key={field.id}>{field.name}<input type={field.type === "number" ? "number" : "text"} min={field.minimum} max={field.maximum} step={field.step} value={String(value ?? "")} onChange={event => setField(field, field.type === "number" ? Number(event.target.value) : event.target.value)} />{field.suffix && <small>{field.suffix}</small>}</label>;
  }

  return <>
    <section className="climate-strip"><Sprout /><div><b>Climate planning profile</b><small>USDA zone {climate.hardinessZone || "not set"} · {climate.medianGrowingSeasonDays ?? "Unknown"} estimated frost-free days</small></div><label>Last spring frost<input type="date" value={climate.averageLastSpringFrost} onChange={event => onClimate("averageLastSpringFrost", event.target.value)} /></label><label>First fall frost<input type="date" value={climate.averageFirstFallFrost} onChange={event => onClimate("averageFirstFallFrost", event.target.value)} /></label></section>
    <div className="garden-layout">
      <section className="area-list"><div className="garden-panel-head"><div><h2>Your growing areas</h2><p>{areas.length} configured</p></div><button className="icon-action" onClick={() => setAdding(true)} aria-label="Add growing area"><CirclePlus /></button></div>{areas.length ? areas.map(area => { const areaType = agricultureRegistry.typeById.get(area.typeId)!; return <button className={selected?.id === area.id ? "selected" : ""} key={area.id} onClick={() => setSelectedId(area.id)}><span><Leaf /></span><div><b>{area.name}</b><small>{areaType.name} · {calculateGrowingArea(areaType, area.dimensions, area.quantity).summary}</small></div><i className={`area-status ${area.status}`}>{area.status}</i></button>; }) : <div className="garden-empty"><Leaf /><h3>No growing areas yet</h3><p>Add anything from an in-ground garden to an indoor rack.</p><button className="primary" onClick={() => setAdding(true)}>Add growing area</button></div>}</section>
      <section className="recommendation-panel"><div className="garden-panel-head"><div><h2>{selected ? `Crop suitability for ${selected.name}` : "Crop suitability"}</h2><p>Suitability guidance remains separate from committed work.</p></div></div>{selected ? <div className="crop-grid">{recommendations.map(result => { const crop = agricultureRegistry.cropById.get(result.cropId)!; return <article key={result.cropId} className={`crop-result ${result.suitabilityTier}`}><div><b>{crop.name}</b><small>{crop.lifecycle} · score {result.overallScore}</small></div><span>{result.tierName}</span><p>{result.phrase}. {result.explanations[0]}</p>{result.requiredInterventions[0] && <em>{result.requiredInterventions[0]}</em>}</article>; })}</div> : <div className="garden-empty"><Sprout /><p>Add a growing area to see crop matches.</p></div>}</section>
    </div>
    {selected && <button className="delete-area" onClick={() => { if (confirm(`Remove ${selected.name}?`)) { const next = areas.filter(area => area.id !== selected.id); onAreas(next); setSelectedId(next[0]?.id ?? ""); } }}><Trash2 />Remove {selected.name}</button>}
    {adding && <div className="modal-backdrop garden-modal-backdrop" onMouseDown={() => setAdding(false)}><form className="garden-modal" onSubmit={saveArea} onMouseDown={event => event.stopPropagation()}><button type="button" className="modal-close" onClick={() => setAdding(false)}><X /></button><span className="eyebrow">Configuration-driven setup</span><h2>Add a growing area</h2><div className="setup-step"><b>1. Growing category</b><div className="category-choices">{agricultureRegistry.categories.map(category => <button type="button" className={categoryId === category.id ? "selected" : ""} onClick={() => chooseCategory(category.id)} key={category.id}>{category.name}</button>)}</div></div><div className="setup-step"><b>2. Growing method</b><div className="type-choices">{availableTypes.map(item => <button type="button" className={typeId === item.id ? "selected" : ""} onClick={() => chooseType(item.id)} key={item.id}>{item.name}{typeId === item.id && <Check />}</button>)}</div></div>{type && <><div className="garden-form-grid"><label>Name<input autoFocus value={name} onChange={event => setName(event.target.value)} placeholder="e.g. South metal bed" required /></label><label>Status<select value={status} onChange={event => setStatus(event.target.value as GrowingAreaStatus)}><option value="active">Active</option><option value="planned">Planned</option><option value="inactive">Inactive</option></select></label>{type.quantitySupport && <label>Identical units<input type="number" min="1" max="999" value={quantity} onChange={event => setQuantity(Math.max(1, Number(event.target.value)))} /></label>}{type.requiredDimensions.map(id => <label key={id}>{dimensions[id] ?? id}<div className="measurement-input"><input type="number" min="0" step="0.1" value={size[id]?.value ?? ""} onChange={event => setDimension(id, event.target.value)} /><span>{defaultDimensionUnit(id) === "count" ? "" : defaultDimensionUnit(id)}</span></div></label>)}</div>{calculation && <div className="calculation-card"><Ruler /><span><b>Calculated capacity</b><small>{calculation.summary}</small></span></div>}<div className="advanced-fields"><h3>Growing conditions</h3><p>Start with what you know; optional details improve recommendations.</p><div className="garden-form-grid">{visibleFields(type, attributes).map(renderField)}</div></div></>}{error && <p className="form-error">{error}</p>}<div className="modal-actions"><button type="button" onClick={() => setAdding(false)}>Cancel</button><button className="primary" disabled={!type}><CalendarRange />Save growing area</button></div></form></div>}
  </>;
}
