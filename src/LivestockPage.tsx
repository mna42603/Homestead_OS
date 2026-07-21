import { useMemo, useState } from "react";
import { AlertTriangle, CirclePlus, HeartPulse, Search, Tag } from "lucide-react";
import { synchronizeLivestockRecord } from "./moduleScheduleAdapters";
import {
  animalBreedLabel,
  animalSpeciesLabel,
  enabledSpecies,
  inventoryLivestockMigration,
  loadAnimalRecords,
  saveAnimalRecords,
  type AnimalIdentity,
} from "./livestockDomain";
import { breedsForSpecies, purposeCatalog, speciesDefinition } from "./livestockCatalog";
import { getCapabilityState } from "./settingsRegistry";

export type Animal = AnimalIdentity;

const selectedPurposes = () => {
  const value = getCapabilityState("capability.production-purposes").value;
  const ids = Array.isArray(value) ? value : [];
  return purposeCatalog.filter((item) => ids.includes(item.id));
};

export function LivestockPage() {
  const [animals, setAnimals] = useState<AnimalIdentity[]>(() => {
    const records = loadAnimalRecords();
    records.forEach(synchronizeLivestockRecord);
    return records;
  });
  const species = enabledSpecies();
  const purposes = selectedPurposes();
  const migration = inventoryLivestockMigration();
  const conflicts = migration.flatMap((item) => item.conflicts);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("");
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [speciesId, setSpeciesId] = useState(species[0]?.id ?? "");
  const [breedId, setBreedId] = useState("");
  const [purposeIds, setPurposeIds] = useState<string[]>([]);
  const [routineTitle, setRoutineTitle] = useState("");
  const [routineDate, setRoutineDate] = useState("");
  const [routineRepeat, setRoutineRepeat] = useState<"none" | "daily" | "weekly" | "monthly">("none");

  const allFilterSpecies = useMemo(() => {
    const ids = new Set([...species.map((item) => item.id), ...animals.map((item) => item.speciesId).filter(Boolean)]);
    return [...ids].flatMap((id) => {
      const definition = speciesDefinition(id);
      return definition ? [definition] : [];
    });
  }, [animals, species]);
  const visible = useMemo(() => animals.filter((animal) => {
    const matchesSpecies = !filter || animal.speciesId === filter;
    const haystack = [
      animal.name,
      animal.tag,
      animalSpeciesLabel(animal),
      animalBreedLabel(animal),
    ].join(" ").toLowerCase();
    return matchesSpecies && haystack.includes(query.toLowerCase());
  }), [animals, filter, query]);
  const breeds = breedsForSpecies(speciesId);

  function save() {
    if (!name.trim() || !speciesDefinition(speciesId) || !species.some((item) => item.id === speciesId)) return;
    const selectedSpecies = speciesDefinition(speciesId);
    const poultryFieldsEnabled = getCapabilityState("capability.poultry-records").enabled;
    const animal: AnimalIdentity = {
      schemaVersion: 1,
      id: crypto.randomUUID(),
      name: name.trim(),
      speciesId,
      breedId: breedId || null,
      purposeIds,
      tag: "",
      age: "New",
      sex: "Unknown",
      location: "Unassigned",
      weight: "Not recorded",
      status: "Healthy",
      ...(selectedSpecies?.poultry && poultryFieldsEnabled ? { poultry: { layingStatus: "not-recorded" as const } } : {}),
      careRoutines: routineTitle.trim() && routineDate ? [{
        id: crypto.randomUUID(),
        title: routineTitle.trim(),
        dueDate: routineDate,
        recurrence: routineRepeat,
        category: "care",
        enabled: true,
        outputType: "actionable",
      }] : [],
    };
    const next = [...animals, animal];
    setAnimals(next);
    saveAnimalRecords(next);
    synchronizeLivestockRecord(animal);
    setName("");
    setBreedId("");
    setPurposeIds([]);
    setRoutineTitle("");
    setRoutineDate("");
    setRoutineRepeat("none");
    setAdding(false);
  }

  return <div className="livestock-page">
    <section className="page-title"><div><span className="eyebrow">Livestock</span><h1>Your animals</h1><p>One identity and catalog foundation for every enabled species.</p></div><div className="livestock-actions"><a href="#sales-ad">Create sales ad</a><button className="primary" disabled={!species.length} onClick={() => { setSpeciesId(species[0]?.id ?? ""); setAdding(true); }}><CirclePlus />Add animal</button></div></section>
    {!species.length && <p className="form-error" role="status">Choose at least one species in Homestead Settings before creating an animal. Existing records remain readable below.</p>}
    {conflicts.length > 0 && <aside className="form-error" role="alert"><AlertTriangle /> {conflicts.length} legacy record conflict{conflicts.length === 1 ? "" : "s"} need review before migration. No source record was changed.</aside>}
    <div className="livestock-stats">
      <article><span className="stat-icon"><Tag /></span><div><small>Total animals</small><strong>{animals.length}</strong><p>Across {new Set(animals.map((animal) => animal.speciesId ?? animal.legacySpeciesLabel)).size} recorded species</p></div></article>
      <article><span className="stat-icon green"><HeartPulse /></span><div><small>Health status</small><strong>{animals.filter((animal) => animal.status === "Healthy").length} healthy</strong><p>{animals.filter((animal) => animal.status !== "Healthy").length} needs watching</p></div></article>
      <article><div><small>Enabled species</small><strong>{species.length}</strong><p>Controlled by Homestead Settings</p></div></article>
      <article><div><small>Migration review</small><strong>{conflicts.length}</strong><p>Ambiguous records are never guessed</p></div></article>
    </div>
    <section className="records-panel"><div className="records-heading"><div><h2>Animal records</h2><p>{visible.length} of {animals.length} animals</p></div><div className="record-tools"><label><Search /><input placeholder="Search name, tag, species, or breed" value={query} onChange={(event) => setQuery(event.target.value)} /></label><label><select aria-label="Filter species" value={filter} onChange={(event) => setFilter(event.target.value)}><option value="">All recorded species</option>{allFilterSpecies.map((item) => <option value={item.id} key={item.id}>{item.label}</option>)}</select></label></div></div>
      {visible.map((animal) => <article className="animal-row animal-row-link" key={animal.id} onClick={() => { sessionStorage.setItem("hearthland.open-animal", animal.id); window.location.hash = "animal-profile"; }}>
        <span className={"animal-avatar " + (animal.speciesId ?? "review")}>{animal.name[0]}</span>
        <div className="animal-name"><h3>{animal.name}</h3><p>{animal.tag || "No tag"} · {animalBreedLabel(animal)}</p></div>
        <div><small>Species</small><b>{animalSpeciesLabel(animal)}</b></div>
        <div><small>Age / sex</small><b>{animal.age} · {animal.sex}</b></div>
        <div><small>Location</small><b>{animal.location}</b></div>
        <div><small>Last weight</small><b>{animal.weight}</b></div>
        <span className={"status-pill " + animal.status.toLowerCase()}>{animal.status}</span>
      </article>)}
    </section>
    {adding && <div className="modal-backdrop" onMouseDown={() => setAdding(false)}><div className="garden-modal" onMouseDown={(event) => event.stopPropagation()}><span className="eyebrow">Livestock setup</span><h2>Add an animal</h2>
      <label>Name<input autoFocus value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Dolly" /></label>
      <label>Species<select value={speciesId} onChange={(event) => { setSpeciesId(event.target.value); setBreedId(""); }} required>{species.map((item) => <option value={item.id} key={item.id}>{item.label}</option>)}</select></label>
      <label>Breed<select value={breedId} onChange={(event) => setBreedId(event.target.value)}><option value="">Not recorded</option>{breeds.map((item) => <option value={item.id} key={item.id}>{item.label}</option>)}</select></label>
      {purposes.length > 0 && <fieldset><legend>Purposes</legend>{purposes.map((item) => <label key={item.id}><input type="checkbox" checked={purposeIds.includes(item.id)} onChange={() => setPurposeIds((current) => current.includes(item.id) ? current.filter((id) => id !== item.id) : [...current, item.id])} /> {item.label}</label>)}</fieldset>}
      <label>First care reminder (optional)<input value={routineTitle} onChange={(event) => setRoutineTitle(event.target.value)} placeholder="e.g. Weigh-in" /></label>
      <label>First care date<input type="date" value={routineDate} onChange={(event) => setRoutineDate(event.target.value)} /></label>
      <label>Care repeats<select value={routineRepeat} onChange={(event) => setRoutineRepeat(event.target.value as typeof routineRepeat)}><option value="none">Does not repeat</option><option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option></select></label>
      <div className="modal-actions"><button onClick={() => setAdding(false)}>Cancel</button><button className="primary" disabled={!name.trim() || !speciesId} onClick={save}>Save animal</button></div>
    </div></div>}
  </div>;
}
