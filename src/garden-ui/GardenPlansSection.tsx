import { useState, type FormEvent } from "react";
import { CalendarRange, ClipboardCheck, CirclePlus, ShieldAlert, Sprout, X } from "lucide-react";
import type { ClimateProfile } from "../climateProfile";
import type { GrowingArea } from "../growingAreaStorage";
import { gardenCatalog, plantName } from "../gardenCatalog";
import { acceptCropPlan, addGardenDays, makeCropPlan, recalculateCropPlan } from "../gardenScheduling";
import { archiveCropPlan, listGardenStages, saveCropPlan } from "../gardenStorage";
import type { CropPlan, PlantingMethod } from "../gardenDomain";

const today = () => new Date().toISOString().slice(0, 10);

export function GardenPlansSection({ areas, climate, plans, onChange, onNotice }: { areas: GrowingArea[]; climate: ClimateProfile; plans: CropPlan[]; onChange: () => void; onNotice: (message: string) => void }) {
  const [adding, setAdding] = useState(false);
  const [selectedId, setSelectedId] = useState(plans[0]?.id ?? "");
  const selected = plans.find(plan => plan.id === selectedId) ?? plans[0];
  const area = selected ? areas.find(item => item.id === selected.growingAreaId) : null;
  const stages = selected ? listGardenStages(selected.id).filter(item => item.status !== "archived") : [];
  const [form, setForm] = useState({
    name: "",
    plantId: gardenCatalog.plants.find(plant => plant.garden_ready)?.id ?? "",
    growingAreaId: areas[0]?.id ?? "",
    seedStartAreaId: "",
    method: "indoor_seed_start_transplant" as PlantingMethod,
    season: "spring" as CropPlan["seasonMode"],
    targetDate: addGardenDays(today(), 21),
    harvestDeadline: "",
    maturity: "",
    interval: "",
    count: "",
  });

  function createPlan(event: FormEvent) {
    event.preventDefault();
    const growingArea = areas.find(item => item.id === form.growingAreaId);
    if (!growingArea) return;
    const plan = makeCropPlan({
      name: form.name, plantId: form.plantId, growingAreaId: form.growingAreaId,
      seedStartAreaId: form.seedStartAreaId || null, plantingMethod: form.method,
      seasonMode: form.season, targetDate: form.targetDate, harvestDeadline: form.harvestDeadline,
      daysToMaturity: form.maturity ? Number(form.maturity) : null,
      successionIntervalDays: form.interval ? Number(form.interval) : null,
      successionCount: form.count ? Number(form.count) : null,
    });
    saveCropPlan(plan);
    recalculateCropPlan(plan, growingArea, climate);
    setSelectedId(plan.id); setAdding(false); onChange();
    onNotice("Crop plan saved as a recommendation. No Tasks were created.");
  }
  function accept() {
    if (!selected || !area) return;
    acceptCropPlan(selected, area, climate); onChange();
    onNotice("Crop plan accepted. Actionable stages are now visible in Tasks and Calendar.");
  }

  return <div className="garden-workspace">
    <section className="garden-list-panel">
      <div className="garden-panel-head"><div><h2>Crop plans</h2><p>Recommendations become work only after acceptance.</p></div><button className="icon-action" onClick={() => setAdding(true)}><CirclePlus /></button></div>
      {plans.length ? plans.map(plan => <button key={plan.id} className={selected?.id === plan.id ? "selected" : ""} onClick={() => setSelectedId(plan.id)}><span><Sprout /></span><div><b>{plan.name}</b><small>{plantName(gardenCatalog.plantById.get(plan.plantId)!)} · {plan.targetDate}</small></div><i className={`plan-state ${plan.state}`}>{plan.state}</i></button>) : <div className="garden-empty"><CalendarRange /><h3>No crop plans yet</h3><p>Create a recommendation for a crop and growing area.</p><button className="primary" disabled={!areas.length} onClick={() => setAdding(true)}>Create crop plan</button></div>}
    </section>
    <section className="garden-detail-panel">
      {selected && area ? <>
        <div className="garden-detail-head"><div><span className="eyebrow">Calculated plan</span><h2>{selected.name}</h2><p>{area.name} · {selected.plantingMethod.replaceAll("_", " ")} · {selected.seasonMode}</p></div><div className="detail-actions">{selected.state !== "accepted" && <button className="primary" onClick={accept}><ClipboardCheck />Accept plan</button>}<button onClick={() => { archiveCropPlan(selected.id); onChange(); }}>Archive</button></div></div>
        {selected.warnings.length > 0 && <div className="warning-stack">{selected.warnings.map(warning => <p key={warning}><ShieldAlert />{warning}</p>)}</div>}
        <div className="plan-timeline">{stages.map(item => <article key={item.dedupKey}><div className="timeline-date"><b>{new Date(item.plannedDate + "T12:00:00").toLocaleDateString(undefined, { month: "short", day: "numeric" })}</b><span>{item.plannedDate}</span></div><i></i><div><div className="timeline-title"><b>{item.title}</b><span className={`output-chip ${item.outputType}`}>{item.outputType}</span></div><p>{item.description}</p><details><summary>Why this date?</summary><p>{item.explanation}</p>{item.citations.map(citation => <small key={citation.sourceId}>{citation.title} · Evidence {citation.evidenceGrade}</small>)}</details></div></article>)}</div>
      </> : <div className="garden-empty"><CalendarRange /><h3>Select a crop plan</h3><p>The calculation, warnings, citations, and acceptance state will appear here.</p></div>}
    </section>
    {adding && <div className="modal-backdrop garden-modal-backdrop" onMouseDown={() => setAdding(false)}>
      <form className="garden-modal compact-garden-modal" onSubmit={createPlan} onMouseDown={event => event.stopPropagation()}>
        <button type="button" className="modal-close" onClick={() => setAdding(false)}><X /></button><span className="eyebrow">Recommendation first</span><h2>Create crop plan</h2>
        <div className="garden-form-grid">
          <label>Plan name<input required value={form.name} onChange={event => setForm({ ...form, name: event.target.value })} placeholder="Spring tomatoes" /></label>
          <label>Plant<select value={form.plantId} onChange={event => setForm({ ...form, plantId: event.target.value })}>{gardenCatalog.plants.filter(plant => plant.garden_ready).map(plant => <option key={plant.id} value={plant.id}>{plantName(plant)}</option>)}</select></label>
          <label>Destination area<select required value={form.growingAreaId} onChange={event => setForm({ ...form, growingAreaId: event.target.value })}><option value="">Choose</option>{areas.map(area => <option key={area.id} value={area.id}>{area.name}</option>)}</select></label>
          <label>Propagation method<select value={form.method} onChange={event => setForm({ ...form, method: event.target.value as PlantingMethod })}><option value="direct_sow">Direct sow</option><option value="indoor_seed_start_transplant">Start seed and transplant</option><option value="purchased_transplant">Purchased transplant</option><option value="vegetative_propagation">Vegetative propagation</option><option value="perennial_establishment">Perennial establishment</option></select></label>
          {form.method === "indoor_seed_start_transplant" && <label>Seed-start location<select value={form.seedStartAreaId} onChange={event => setForm({ ...form, seedStartAreaId: event.target.value })}><option value="">Not selected</option>{areas.map(area => <option key={area.id} value={area.id}>{area.name}</option>)}</select></label>}
          <label>Season mode<select value={form.season} onChange={event => setForm({ ...form, season: event.target.value as CropPlan["seasonMode"] })}><option value="spring">Spring / normal</option><option value="fall">Fall backward planning</option><option value="tropical">Wet/dry or frost-free</option></select></label>
          <label>Plant or transplant date<input required type="date" value={form.targetDate} onChange={event => setForm({ ...form, targetDate: event.target.value })} /></label>
          {form.season === "fall" && <label>Harvest deadline<input required type="date" value={form.harvestDeadline} onChange={event => setForm({ ...form, harvestDeadline: event.target.value })} /></label>}
          <label>Days to maturity<input type="number" min="1" value={form.maturity} onChange={event => setForm({ ...form, maturity: event.target.value })} placeholder="Variety-specific" /></label>
          <label>Succession interval (days)<input type="number" min="1" value={form.interval} onChange={event => setForm({ ...form, interval: event.target.value })} /></label>
          <label>Succession count<input type="number" min="1" max="24" value={form.count} onChange={event => setForm({ ...form, count: event.target.value })} /></label>
        </div>
        <div className="modal-actions"><button type="button" onClick={() => setAdding(false)}>Cancel</button><button className="primary">Calculate recommendation</button></div>
      </form>
    </div>}
  </div>;
}
