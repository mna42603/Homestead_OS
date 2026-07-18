import { useState, type FormEvent } from "react";
import { Activity, CirclePlus, ShieldAlert } from "lucide-react";
import type { GrowingArea } from "../growingAreaStorage";
import type { CropHealthObservation } from "../gardenDomain";
import { createObservation, differentialDiagnosis } from "../cropHealth";

export function GardenHealthSection({ areas, observations, onChange }: { areas: GrowingArea[]; observations: CropHealthObservation[]; onChange: () => void }) {
  const [selectedId, setSelectedId] = useState(observations[0]?.id ?? "");
  const [form, setForm] = useState({ growingAreaId: areas[0]?.id ?? "", inspected: "10", affected: "1", symptoms: "", signs: "", severity: "low" as CropHealthObservation["severity"], notes: "" });
  const selected = observations.find(item => item.id === selectedId) ?? observations[0];
  const candidates = selected ? differentialDiagnosis(selected) : [];
  function submit(event: FormEvent) {
    event.preventDefault();
    const observation = createObservation({
      growingAreaId: form.growingAreaId, cropPlanId: null, observedAt: new Date().toISOString(),
      inspectedCount: Number(form.inspected), affectedCount: Number(form.affected),
      symptoms: form.symptoms.split(",").map(value => value.trim()).filter(Boolean),
      signs: form.signs.split(",").map(value => value.trim()).filter(Boolean),
      severity: form.severity, distribution: "recorded by user", trend: "new", notes: form.notes, photoDataUrls: [],
    });
    setSelectedId(observation.id); setForm({ ...form, symptoms: "", signs: "", notes: "" }); onChange();
  }
  return <div className="health-layout">
    <section className="garden-control-panel">
      <span className="eyebrow">Observation first</span><h2>Record what you see</h2><p>Observations stay historical even when the diagnosis changes.</p>
      <form onSubmit={submit} className="health-form">
        <label>Growing area<select required value={form.growingAreaId} onChange={event => setForm({ ...form, growingAreaId: event.target.value })}><option value="">Choose</option>{areas.map(area => <option key={area.id} value={area.id}>{area.name}</option>)}</select></label>
        <div className="health-counts"><label>Plants inspected<input type="number" min="1" value={form.inspected} onChange={event => setForm({ ...form, inspected: event.target.value })} /></label><label>Plants affected<input type="number" min="0" value={form.affected} onChange={event => setForm({ ...form, affected: event.target.value })} /></label></div>
        <label>Symptoms<input required value={form.symptoms} onChange={event => setForm({ ...form, symptoms: event.target.value })} placeholder="e.g. curling, honeydew" /><small>Separate multiple observations with commas.</small></label>
        <label>Signs<input value={form.signs} onChange={event => setForm({ ...form, signs: event.target.value })} placeholder="e.g. insects, webbing, spores" /></label>
        <label>Severity<select value={form.severity} onChange={event => setForm({ ...form, severity: event.target.value as CropHealthObservation["severity"] })}><option value="trace">Trace</option><option value="low">Low</option><option value="moderate">Moderate</option><option value="high">High</option></select></label>
        <label>Notes<textarea value={form.notes} onChange={event => setForm({ ...form, notes: event.target.value })} /></label>
        <button className="primary" disabled={!areas.length}><CirclePlus />Save observation</button>
      </form>
    </section>
    <section className="garden-detail-panel health-history">
      <div className="garden-panel-head"><div><h2>History & differential</h2><p>Candidate matches are not authoritative diagnoses.</p></div></div>
      <div className="observation-chips">{observations.map(item => <button className={selected?.id === item.id ? "selected" : ""} key={item.id} onClick={() => setSelectedId(item.id)}>{new Date(item.observedAt).toLocaleDateString()} · {item.symptoms[0]}</button>)}</div>
      {selected ? <div className="diagnosis-list">
        <div className="observation-summary"><b>{selected.affectedCount} of {selected.inspectedCount} affected</b><span className={`severity ${selected.severity}`}>{selected.severity}</span><p>{selected.symptoms.join(", ")}</p></div>
        {candidates.length ? candidates.map(candidate => <article key={candidate.threat.id}><div><b>{candidate.threat.common_name}</b><span>{candidate.score}% match</span></div><small>{candidate.threat.class.replaceAll("_", " ")} · {candidate.threat.identity_status.replaceAll("_", " ")}</small><p>{candidate.nextChecks[0]}</p>{candidate.threat.class === "abiotic" && <em>No pesticide suggestion: verify environmental and soil causes.</em>}</article>) : <div className="garden-empty"><ShieldAlert /><h3>No representative match</h3><p>Continue scouting or consult a local extension or diagnostic lab.</p></div>}
      </div> : <div className="garden-empty"><Activity /><h3>No observations yet</h3><p>Record symptoms and signs without assuming the cause.</p></div>}
    </section>
  </div>;
}
