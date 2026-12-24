import { dateOnlyFromLocalDate } from "./canonicalValues";
import { useEffect, useMemo, useRef, useState } from "react";
import { Archive, CirclePlus, HeartPulse, MapPin, Pencil, Scale, Stethoscope, Trash2, X } from "lucide-react";
import {
  animalBreedLabel,
  animalDisplayStatus,
  animalLifecycleStatus,
  animalSpeciesLabel,
  archiveAnimalRecord,
  birthLabel,
  enabledSpecies,
  inspectAnimalDependencies,
  isAnimalArchived,
  listLinkedAnimalDocuments,
  livestockAnimalCanManage,
  loadAnimalRecords,
  originLabel,
  removeAnimalRecord,
  visibleAnimalDependencies,
  restoreAnimalRecord,
  saveAnimalRecords,
  setAnimalLifecycleStatus,
  updateIndividualAnimal,
  type AnimalDependency,
  type AnimalHealthStatus,
  type AnimalIdentity,
  type AnimalLifecycleStatus,
} from "./livestockDomain";
import { LIVESTOCK_HISTORY_KEY, livestockStorage } from "./livestockStorage";
import { upcomingLivestockWork } from "./livestockCareRoutines";
import { synchronizeLivestockRecord } from "./moduleScheduleAdapters";
import { loadSessionAccount } from "./userAccounts";
import { livestockHealthPermission } from "./livestockHealth";
import { AccessibleDialog } from "./components/AccessibleDialog";
import "./linkedLivestockWork.css";
import "./property.css";
import "./calmModule.css";
import "./animalProfile.css";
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

const sexOptions = ["Unknown", "Female", "Male", "Female intact", "Male intact", "Female spayed", "Male neutered", "Other / species-specific"];

function syncAnimalWork(animal: AnimalIdentity) {
  const lifecycle = animalLifecycleStatus(animal);
  synchronizeLivestockRecord({ ...animal, active: lifecycle === "active", status: lifecycle === "active" ? animal.status : lifecycle });
}

export function AnimalProfile() {
  const [animals, setAnimals] = useState<AnimalIdentity[]>(loadAnimalRecords);
  const [selectedId, setSelectedId] = useState(() => sessionStorage.getItem("hearthland.open-animal") || loadAnimalRecords().find((animal) => !isAnimalArchived(animal))?.id || loadAnimalRecords()[0]?.id || "");
  const [history, setHistory] = useState<HistoryItem[]>(loadHistory);
  const [kind, setKind] = useState<Exclude<HistoryItem["kind"], "Health">>("Weight");
  const [detail, setDetail] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [editing, setEditing] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [editName, setEditName] = useState("");
  const [editSpeciesId, setEditSpeciesId] = useState("");
  const [editSex, setEditSex] = useState("Unknown");
  const [editTag, setEditTag] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [editStatus, setEditStatus] = useState<AnimalHealthStatus>("Healthy");
  const [editLifecycle, setEditLifecycle] = useState<AnimalLifecycleStatus>("active");
  const [editLocation, setEditLocation] = useState("");
  const [editError, setEditError] = useState("");
  const [removeError, setRemoveError] = useState("");
  const [dependencies, setDependencies] = useState<AnimalDependency[]>([]);
  const [documentCheckUnavailable, setDocumentCheckUnavailable] = useState(false);
  const [message, setMessage] = useState("");
  const editTriggerRef = useRef<HTMLButtonElement>(null);
  const removeTriggerRef = useRef<HTMLButtonElement>(null);
  const editErrorRef = useRef<HTMLParagraphElement>(null);
  const account = loadSessionAccount();
  const canManage = livestockAnimalCanManage(account);
  const canViewHealth = livestockHealthPermission(account, "view").allowed;
  const visibleDependencies = visibleAnimalDependencies(dependencies, canViewHealth);
  const species = enabledSpecies();
  const selected = animals.find((animal) => animal.id === selectedId);
  const visibleAnimals = animals.filter((animal) => showArchived || !isAnimalArchived(animal) || animal.id === selectedId);
  const linkedWork = selected ? upcomingLivestockWork(selected.id) : { tasks: [], events: [] };
  const entries = useMemo(() => history.filter((item) => item.animalId === selectedId && item.kind !== "Health").sort((left, right) => right.date.localeCompare(left.date)), [history, selectedId]);
  const speciesChoices = useMemo(() => {
    const ids = new Set([...species.map((item) => item.id), selected?.speciesId].filter((id): id is string => Boolean(id)));
    return [...ids].map((id) => species.find((item) => item.id === id) ?? { id, label: animalSpeciesLabel(selected ?? { speciesId: id }) });
  }, [selected, species]);

  function refresh(preferredId?: string) {
    const next = loadAnimalRecords();
    setAnimals(next);
    setHistory(loadHistory());
    const fallback = next.find((animal) => !isAnimalArchived(animal))?.id ?? next[0]?.id ?? "";
    setSelectedId(preferredId && next.some((animal) => animal.id === preferredId) ? preferredId : fallback);
  }

  useEffect(() => {
    const onChange = () => refresh(selectedId);
    window.addEventListener("hearthland-livestock-change", onChange);
    return () => window.removeEventListener("hearthland-livestock-change", onChange);
  }, [selectedId]);

  function addHistory() {
    if (!canManage || !selectedId || !detail.trim()) return;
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

  function openEdit() {
    if (!selected || !canManage) return;
    setEditName(selected.name);
    setEditSpeciesId(selected.speciesId ?? species[0]?.id ?? "");
    setEditSex(selected.sex || "Unknown");
    setEditTag(selected.tag);
    setEditNotes(selected.intakeNotes ?? "");
    setEditStatus(selected.status);
    setEditLifecycle(animalLifecycleStatus(selected));
    setEditLocation(selected.location === "Unassigned" ? "" : selected.location);
    setEditError("");
    setEditing(true);
  }

  function saveEdit() {
    if (!selected || !canManage) return;
    const result = updateIndividualAnimal(selected.id, { name: editName, speciesId: editSpeciesId, sex: editSex, tag: editTag, notes: editNotes, status: editStatus, lifecycleStatus: editLifecycle, location: editLocation }, animals);
    if (!result.ok) { setEditError(result.error); queueMicrotask(() => { editErrorRef.current?.focus(); editErrorRef.current?.scrollIntoView?.({ block: "nearest" }); }); return; }
    syncAnimalWork(result.value);
    sessionStorage.setItem("hearthland.open-animal", result.value.id);
    setEditing(false);
    setMessage(`${result.value.name} updated.`);
    refresh(result.value.id);
  }

  function changeLifecycle(lifecycleStatus: AnimalLifecycleStatus) {
    if (!selected || !canManage) return;
    const result = setAnimalLifecycleStatus(selected.id, lifecycleStatus, animals);
    if (!result.ok) { setMessage(result.error); return; }
    syncAnimalWork(result.value);
    setMessage(`${result.value.name} marked ${animalDisplayStatus(result.value).toLowerCase()}.`);
    refresh(result.value.id);
  }

  async function loadRemoveDependencies(animalId: string) {
    let documents: Array<{ id: string; fileName: string }> = [];
    let unavailable = false;
    try {
      documents = await listLinkedAnimalDocuments(animalId);
    } catch {
      unavailable = true;
    }
    setDocumentCheckUnavailable(unavailable);
    setDependencies(inspectAnimalDependencies(animalId, livestockStorage, documents));
    return documents;
  }

  function openRemove() {
    if (!selected || !canManage) return;
    setRemoveError("");
    setRemoving(true);
    void loadRemoveDependencies(selected.id);
  }

  function archiveSelected() {
    if (!selected || !canManage) return;
    const result = archiveAnimalRecord(selected.id, animals);
    if (!result.ok) { setRemoveError(result.error); return; }
    syncAnimalWork(result.value);
    setRemoving(false);
    setShowArchived(true);
    setMessage(`${result.value.name} archived. Historical records were preserved.`);
    refresh(result.value.id);
  }

  function restoreSelected() {
    if (!selected || !canManage) return;
    const result = restoreAnimalRecord(selected.id, animals);
    if (!result.ok) { setMessage(result.error); return; }
    syncAnimalWork(result.value);
    setMessage(`${result.value.name} restored.`);
    refresh(result.value.id);
  }

  async function deleteSelected() {
    if (!selected || !canManage) return;
    const documents = await loadRemoveDependencies(selected.id);
    const result = removeAnimalRecord(selected.id, true, animals, loadSessionAccount(), livestockStorage, documents);
    if (!result.ok) { setDependencies(result.dependencies ?? inspectAnimalDependencies(selected.id, livestockStorage, documents)); setRemoveError(result.error); return; }
    setRemoving(false);
    sessionStorage.removeItem("hearthland.open-animal");
    setMessage("Animal permanently removed.");
    refresh();
  }

  return <div className="animal-workspace calm-module"><section className="page-title"><div><span className="eyebrow">Livestock records</span><h1>Individual animal records</h1><p>Shared identity, care, weight, location, and observation history for every species.</p></div><p><a href="#livestock">Back to animals</a></p></section>
    {message && <p role="status">{message}</p>}
    <div className="animal-detail-layout">
    <aside className="animal-picker"><h2>Animals</h2><label className="animal-archive-toggle"><input type="checkbox" checked={showArchived} onChange={(event) => setShowArchived(event.target.checked)} /> Show archived</label>{visibleAnimals.length ? visibleAnimals.map((animal) => <button className={animal.id === selectedId ? "active" : ""} key={animal.id} onClick={() => { setSelectedId(animal.id); sessionStorage.setItem("hearthland.open-animal", animal.id); setMessage(""); }}><b>{animal.name}</b><small>{animal.tag || "No tag"} / {animalSpeciesLabel(animal)} / {animalDisplayStatus(animal)}</small></button>) : <p>No animals yet. Add one from Livestock.</p>}</aside>
    <section className="animal-detail-panel">{selected ? <><div className="animal-detail-head"><span className="animal-avatar">{selected.name[0]}</span><div><h2>{selected.name}</h2><p>{selected.tag || "No tag"} / {animalBreedLabel(selected)}</p></div><span className={"status-pill " + animalDisplayStatus(selected).toLowerCase()}>{animalDisplayStatus(selected)}</span></div>
      {canManage && <div className="animal-record-actions">
        {isAnimalArchived(selected) ? <button type="button" className="calm-secondary" onClick={restoreSelected}>Restore</button> : <button ref={editTriggerRef} type="button" className="calm-secondary" onClick={openEdit}><Pencil />Edit</button>}
        {!isAnimalArchived(selected) && <label>Status<select aria-label={`Change status for ${selected.name}`} value={animalLifecycleStatus(selected)} onChange={(event) => changeLifecycle(event.target.value as AnimalLifecycleStatus)}><option value="active">Active</option><option value="sold">Sold</option><option value="deceased">Deceased</option><option value="archived">Archived</option></select></label>}
        <button ref={removeTriggerRef} type="button" className="calm-secondary" onClick={openRemove}><Trash2 />Remove</button>
      </div>}
      <div className="animal-facts"><article><small>Species</small><b>{animalSpeciesLabel(selected)}</b></article><article><small>Birth / sex</small><b>{birthLabel(selected.birth)} / {selected.sex}</b></article><article><small>Origin</small><b>{originLabel(selected.origin)}</b></article><article><small>Location</small><b>{selected.location}</b></article><article><small>Last weight</small><b>{selected.weight}</b></article>{selected.intakeNotes && <article><small>Notes</small><b>{selected.intakeNotes}</b></article>}{selected.identifiers?.filter((identifier) => identifier.state === "active").map((identifier) => <article key={identifier.id}><small>{identifier.type.replaceAll("-", " ")}</small><b>{identifier.value}{identifier.color ? ` · ${identifier.color}` : ""}</b></article>)}{selected.poultry?.legBand && <article><small>Leg band</small><b>{selected.poultry.legBand}</b></article>}</div>
      <DocumentLinksPanel owner="livestock" recordId={selected.id} category="animal-photo-or-evidence" restricted /><section className="linked-livestock-work"><h3>Upcoming linked work</h3>{linkedWork.tasks.length + linkedWork.events.length === 0 ? <p>No upcoming Tasks or Calendar items.</p> : <>{linkedWork.tasks.map((task) => <a href="#tasks" key={task.id}><b>{task.title}</b><small>{task.dueDate} · Task</small></a>)}{linkedWork.events.map((event) => <a href="#calendar" key={event.id}><b>{event.title}</b><small>{event.startDate} · Calendar</small></a>)}</>}</section>
      {canManage && <div className="history-entry"><h3>Add general record</h3><p>Clinical observations and treatment are private records managed from Livestock Health.</p><div><label>Record type<select value={kind} onChange={(event) => setKind(event.target.value as typeof kind)}><option>Weight</option><option>Move</option><option>Note</option></select></label><label>Details<input value={detail} onChange={(event) => setDetail(event.target.value)} placeholder={kind === "Weight" ? "e.g. 146 lb" : "Describe this record"} /></label><button data-process-action className="primary" onClick={addHistory}><CirclePlus />Save record</button></div></div>}
      <section className="animal-history"><div className="garden-panel-head"><div><h2>History</h2><p>{entries.length} records for {selected.name}</p></div></div>{entries.length ? entries.map((item) => <article key={item.id}><span>{item.kind === "Weight" ? <Scale /> : item.kind === "Health" ? <HeartPulse /> : item.kind === "Move" ? <MapPin /> : <Stethoscope />}</span><div><b>{item.kind}</b><small>{item.detail}</small></div><time>{item.date}</time></article>) : <p className="property-empty">No history yet. Add the first record above.</p>}</section>
    </> : <p className="property-empty">Select an animal to view its record.</p>}</section>
  </div>
    {editing && canManage && selected && <AccessibleDialog titleId="animal-edit-title" onClose={() => setEditing(false)} openerRef={editTriggerRef} className="garden-modal calm-sheet animal-edit-sheet"><button type="button" className="modal-close" aria-label="Close animal editor" onClick={() => setEditing(false)}><X /></button>
      <form onSubmit={(event) => { event.preventDefault(); saveEdit(); }}>
      <h2 id="animal-edit-title">Edit {selected.name}</h2>
      {editError && <p ref={editErrorRef} className="form-error" role="alert" tabIndex={-1}>{editError}</p>}
      <div className="calm-sheet-fields">
        <label>Name<input autoFocus data-autofocus aria-label="Animal name" value={editName} onChange={(event) => setEditName(event.target.value)} /></label>
        <label>Kind of animal<select aria-label="Animal species" value={editSpeciesId} onChange={(event) => setEditSpeciesId(event.target.value)}>{speciesChoices.map((item) => <option value={item.id} key={item.id}>{item.label}</option>)}</select></label>
        <label>Sex / gender<select aria-label="Animal sex" value={editSex} onChange={(event) => setEditSex(event.target.value)}>{sexOptions.map((option) => <option key={option}>{option}</option>)}</select></label>
        <label>Tag / identifier<input aria-label="Animal tag" value={editTag} onChange={(event) => setEditTag(event.target.value)} /></label>
        <label>Health status<select aria-label="Animal health status" value={editStatus} onChange={(event) => setEditStatus(event.target.value as AnimalHealthStatus)}><option>Healthy</option><option>Watch</option></select></label>
        <label>Record status<select aria-label="Animal record status" value={editLifecycle} onChange={(event) => setEditLifecycle(event.target.value as AnimalLifecycleStatus)}><option value="active">Active</option><option value="sold">Sold</option><option value="deceased">Deceased</option><option value="archived">Archived</option></select></label>
        <label>Location<input aria-label="Animal location" value={editLocation} onChange={(event) => setEditLocation(event.target.value)} /></label>
        <label>Notes<textarea aria-label="Animal notes" value={editNotes} onChange={(event) => setEditNotes(event.target.value)} /></label>
      </div>
      <div className="modal-actions"><button type="button" className="calm-secondary" onClick={() => setEditing(false)}>Cancel</button><button type="submit" className="calm-primary primary">Save</button></div>
      </form>
    </AccessibleDialog>}
    {removing && canManage && selected && <AccessibleDialog titleId="animal-remove-title" onClose={() => setRemoving(false)} openerRef={removeTriggerRef} className="garden-modal calm-sheet animal-remove-sheet"><button type="button" className="modal-close" aria-label="Close remove animal dialog" onClick={() => setRemoving(false)}><X /></button><h2 id="animal-remove-title" data-autofocus tabIndex={-1}>Remove {selected.name}?</h2>
      <p>{visibleDependencies.length ? `${selected.name} has dependent records. Permanent deletion is disabled so history cannot be orphaned.` : documentCheckUnavailable ? `${selected.name} can be archived. Shared documents could not be checked, so archive this animal if photos or evidence may still be attached.` : `${selected.name} has no dependent records and may be permanently deleted after confirmation.`}</p>
      {!documentCheckUnavailable && <p>Linked photos and evidence stay with an archived record. Permanent deletion is blocked while documents remain attached.</p>}
      {documentCheckUnavailable && <p role="status">Shared documents could not be checked. Archive this animal if photos or evidence may still be attached.</p>}
      {visibleDependencies.length > 0 && <ul className="animal-dependency-list">{visibleDependencies.map((item) => <li key={`${item.kind}:${item.id}`}>{item.kind === "Health records" ? item.label : `${item.kind}: ${item.label}`}</li>)}</ul>}
      {removeError && <p className="form-error" role="alert">{removeError}</p>}
      <div className="modal-actions"><button type="button" className="calm-secondary" onClick={() => setRemoving(false)}>Cancel</button>{!isAnimalArchived(selected) && <button type="button" className="calm-secondary" aria-label={`Archive ${selected.name}`} onClick={archiveSelected}><Archive />Archive</button>}<button type="button" className="calm-secondary animal-delete" aria-label={`Delete permanently ${selected.name}`} disabled={visibleDependencies.length > 0} onClick={() => void deleteSelected()}><Trash2 />Delete permanently</button></div>
    </AccessibleDialog>}
  </div>;
}
