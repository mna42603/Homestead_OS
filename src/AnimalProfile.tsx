import { dateOnlyFromLocalDate } from "./canonicalValues";
import { useMemo, useState } from "react";
import { CirclePlus, HeartPulse, MapPin, Scale, Stethoscope } from "lucide-react";
import {
  animalBreedLabel,
  animalSpeciesLabel,
  birthLabel,
  originLabel,
  loadAnimalRecords,
  saveAnimalRecords,
  type AnimalIdentity,
} from "./livestockDomain";
import { LIVESTOCK_HISTORY_KEY, livestockStorage } from "./livestockStorage";
import { upcomingLivestockWork } from "./livestockCareRoutines";
import "./linkedLivestockWork.css";
import { DocumentLinksPanel } from "./DocumentLinksPanel";

export type AnimalRecord = { id: string; name: string; image?: string };
type HistoryItem = { id: string; animalId: string; kind: "Weight" | "Health" | "Move" | "Note"; date: string; detail: string };

const loadHistory = () => {
  try {
    const value = JSON.parse(livestockStorage.getItem(LIVESTOCK_HISTORY_KEY) ?? "[]");
    return Array.isArray(value) ? value as HistoryItem[] : [];
  } catch {
    return [];
  }
};

export function AnimalProfile() {
  const [animals, setAnimals] = useState<AnimalIdentity[]>(loadAnimalRecords);
  const [selectedId, setSelectedId] = useState(() => sessionStorage.getItem("hearthland.open-animal") || loadAnimalRecords()[0]?.id || "");
  const [history, setHistory] = useState<HistoryItem[]>(loadHistory);
  const [kind, setKind] = useState<Exclude<HistoryItem["kind"], "Health">>("Weight");
  const [detail, setDetail] = useState("");
  const selected = animals.find((animal) => animal.id === selectedId);
  const linkedWork = selected ? upcomingLivestockWork(selected.id) : { tasks: [], events: [] };
  const entries = useMemo(() => history.filter((item) => item.animalId === selectedId && item.kind !== "Health").sort((left, right) => right.date.localeCompare(left.date)), [history, selectedId]);

  function addHistory() {
    if (!selectedId || !detail.trim()) return;
    const next = [...history, { id: crypto.randomUUID(), animalId: selectedId, kind, date: dateOnlyFromLocalDate(new Date()), detail: detail.trim() }];
    setHistory(next);
    livestockStorage.setItem(LIVESTOCK_HISTORY_KEY, JSON.stringify(next));
    if (kind === "Weight") {
      const updated = animals.map((animal) => animal.id === selectedId ? { ...animal, weight: detail.trim() } : animal);
      setAnimals(updated);
      saveAnimalRecords(updated);
    }
    setDetail("");
  }

  return <div className="animal-workspace"><section className="page-title"><div><span className="eyebrow">Livestock records</span><h1>Individual animal records</h1><p>Shared identity, care, weight, location, and observation history for every species.</p></div></section><div className="animal-detail-layout">
    <aside className="animal-picker"><h2>Animals</h2>{animals.length ? animals.map((animal) => <button className={animal.id === selectedId ? "active" : ""} key={animal.id} onClick={() => setSelectedId(animal.id)}><b>{animal.name}</b><small>{animal.tag || "No tag"} / {animalSpeciesLabel(animal)}</small></button>) : <p>No animals yet. Add one from Livestock.</p>}</aside>
    <section className="animal-detail-panel">{selected ? <><div className="animal-detail-head"><span className="animal-avatar">{selected.name[0]}</span><div><h2>{selected.name}</h2><p>{selected.tag || "No tag"} / {animalBreedLabel(selected)}</p></div><span className={"status-pill " + selected.status.toLowerCase()}>{selected.status}</span></div>
      <div className="animal-facts"><article><small>Species</small><b>{animalSpeciesLabel(selected)}</b></article><article><small>Birth / sex</small><b>{birthLabel(selected.birth)} / {selected.sex}</b></article><article><small>Origin</small><b>{originLabel(selected.origin)}</b></article><article><small>Location</small><b>{selected.location}</b></article><article><small>Last weight</small><b>{selected.weight}</b></article>{selected.identifiers?.filter((identifier) => identifier.state === "active").map((identifier) => <article key={identifier.id}><small>{identifier.type.replaceAll("-", " ")}</small><b>{identifier.value}{identifier.color ? ` · ${identifier.color}` : ""}</b></article>)}{selected.poultry?.legBand && <article><small>Leg band</small><b>{selected.poultry.legBand}</b></article>}</div>
      <DocumentLinksPanel owner="livestock" recordId={selected.id} category="animal-photo-or-evidence" restricted /><section className="linked-livestock-work"><h3>Upcoming linked work</h3>{linkedWork.tasks.length + linkedWork.events.length === 0 ? <p>No upcoming Tasks or Calendar items.</p> : <>{linkedWork.tasks.map((task) => <a href="#tasks" key={task.id}><b>{task.title}</b><small>{task.dueDate} · Task</small></a>)}{linkedWork.events.map((event) => <a href="#calendar" key={event.id}><b>{event.title}</b><small>{event.startDate} · Calendar</small></a>)}</>}</section>
      <div className="history-entry"><h3>Add general record</h3><p>Clinical observations and treatment are private records managed from Livestock Health.</p><div><label>Record type<select value={kind} onChange={(event) => setKind(event.target.value as typeof kind)}><option>Weight</option><option>Move</option><option>Note</option></select></label><label>Details<input value={detail} onChange={(event) => setDetail(event.target.value)} placeholder={kind === "Weight" ? "e.g. 146 lb" : "Describe this record"} /></label><button data-process-action className="primary" onClick={addHistory}><CirclePlus />Save record</button></div></div>
      <section className="animal-history"><div className="garden-panel-head"><div><h2>History</h2><p>{entries.length} records for {selected.name}</p></div></div>{entries.length ? entries.map((item) => <article key={item.id}><span>{item.kind === "Weight" ? <Scale /> : item.kind === "Health" ? <HeartPulse /> : item.kind === "Move" ? <MapPin /> : <Stethoscope />}</span><div><b>{item.kind}</b><small>{item.detail}</small></div><time>{item.date}</time></article>) : <p className="property-empty">No history yet. Add the first record above.</p>}</section>
    </> : <p className="property-empty">Select an animal to view its record.</p>}</section>
  </div></div>;
}
