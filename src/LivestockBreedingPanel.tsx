import { dateOnlyFromLocalDate } from "./canonicalValues";
import { useEffect, useState } from "react";
import { Baby, Bird, CalendarRange, Egg, X } from "lucide-react";
import { AccessibleDialog } from "./components/AccessibleDialog";
import { loadAnimalRecords } from "./livestockDomain";
import { loadLivestockGroups } from "./livestockGroups";
import { enabledSpecies } from "./livestockDomain";
import {
  createBreedingRecord,
  createIncubationBatch,
  createOffspring,
  hatchRate,
  loadBreedingRecords,
  loadIncubationBatches,
  loadOffspringGenerations,
  updateIncubationBatch,
  type BreedingLifecycle,
  type BreedingRecord,
  type IncubationBatch,
} from "./livestockBreeding";
import { speciesDefinition } from "./livestockCatalog";
import "./livestockBreeding.css";
import { listAssets, openAsset } from "./assetStorage";
import { sessionLocationViewer } from "./landModel";

const today = () => dateOnlyFromLocalDate(new Date());

export function LivestockBreedingPanel() {
  const animals = loadAnimalRecords();
  const groups = loadLivestockGroups().filter((group) => group.status !== "merged" && group.status !== "closed");
  const species = enabledSpecies();
  const equipment = listAssets({ viewer: sessionLocationViewer() }).filter((item) => item.categoryId === "livestock-equipment" || item.assetTypeId === "portable-equipment");
  const [records, setRecords] = useState(loadBreedingRecords);
  const [batches, setBatches] = useState(loadIncubationBatches);
  const [generations, setGenerations] = useState(loadOffspringGenerations);
  const [mode, setMode] = useState<"breeding" | "incubation" | "batch" | "offspring" | null>(null);
  const [selectedRecord, setSelectedRecord] = useState<BreedingRecord | null>(null);
  const [selectedBatch, setSelectedBatch] = useState<IncubationBatch | null>(null);
  const [lifecycle, setLifecycle] = useState<BreedingLifecycle>("mammal-birth");
  const [speciesId, setSpeciesId] = useState(species[0]?.id ?? "");
  const [parentType, setParentType] = useState<"animal" | "group">("animal");
  const [parentId, setParentId] = useState(animals[0]?.id ?? "");
  const [exposureDate, setExposureDate] = useState(today);
  const [durationDays, setDurationDays] = useState("");
  const [toleranceDays, setToleranceDays] = useState("3");
  const [actionable, setActionable] = useState(true);
  const [eggsSet, setEggsSet] = useState("12");
  const [incubatorRef, setIncubatorRef] = useState("");
  const [brooderRef, setBrooderRef] = useState("");
  const [batchAction, setBatchAction] = useState<"candling" | "lockdown" | "hatch">("candling");
  const [fertileEggs, setFertileEggs] = useState("0");
  const [removedEggs, setRemovedEggs] = useState("0");
  const [hatchedCount, setHatchedCount] = useState("0");
  const [offspringMode, setOffspringMode] = useState<"individuals" | "cohort">("cohort");
  const [offspringCount, setOffspringCount] = useState("1");
  const [offspringName, setOffspringName] = useState("");
  const [error, setError] = useState("");

  const eligibleAnimals = animals.filter(animal => animal.speciesId === speciesId);
  const eligibleGroups = groups.filter(group => group.composition.some(item => item.speciesId === speciesId && item.count > 0));
  const eligibleParentIds = (parentType === "animal" ? eligibleAnimals : eligibleGroups).map(item => item.id);
  const parentKey = eligibleParentIds.join("|");
  useEffect(() => {
    if (!eligibleParentIds.includes(parentId)) setParentId(eligibleParentIds[0] ?? "");
  }, [parentType, speciesId, parentId, parentKey]);

  function refresh() {
    setRecords(loadBreedingRecords());
    setBatches(loadIncubationBatches());
    setGenerations(loadOffspringGenerations());
  }

  function openBreeding() {
    const firstMammal = species.find((item) => !item.poultry) ?? species[0];
    setLifecycle("mammal-birth"); setSpeciesId(firstMammal?.id ?? "");
    setParentType(animals.length ? "animal" : "group"); setParentId(animals[0]?.id ?? groups[0]?.id ?? "");
    setDurationDays(""); setToleranceDays("3"); setError(""); setMode("breeding");
  }

  function saveBreeding() {
    const result = createBreedingRecord({
      operationId: crypto.randomUUID(), lifecycle, speciesId,
      breedingGroupId: parentType === "group" ? parentId : null,
      parentAnimalIds: parentType === "animal" ? [parentId] : [],
      parentGroupIds: parentType === "group" ? [parentId] : [],
      exposureDate, serviceDate: exposureDate, durationDays: Number(durationDays), toleranceDays: Number(toleranceDays),
      actionableFollowUp: { enabled: actionable, title: lifecycle === "poultry-hatch" ? "Prepare brooder and hatch area" : "Prepare birth area", assigneeIds: [] },
      status: "expecting",
    });
    if (!result.ok) { setError(result.error); return; }
    refresh(); setMode(null);
  }

  function openIncubation(record: BreedingRecord) {
    setSelectedRecord(record); setEggsSet("12"); setIncubatorRef(""); setBrooderRef(""); setError(""); setMode("incubation");
  }
  function saveIncubation() {
    if (!selectedRecord) return;
    const result = createIncubationBatch({
      operationId: crypto.randomUUID(), breedingRecordId: selectedRecord.id, eggsSet: Number(eggsSet),
      setDate: today(), lockdownDate: "", incubatorRef: incubatorRef || null, brooderRef: brooderRef || null,
    });
    if (!result.ok) { setError(result.error); return; }
    refresh(); setMode(null);
  }
  function openBatch(batch: IncubationBatch) {
    setSelectedBatch(batch); setBatchAction("candling"); setFertileEggs(String(batch.eggsSet - batch.removedFailedEggs));
    setRemovedEggs("0"); setHatchedCount(String(batch.hatchedCount)); setError(""); setMode("batch");
  }
  function saveBatch() {
    if (!selectedBatch) return;
    const operation = batchAction === "candling"
      ? { operationId: crypto.randomUUID(), type: "candling" as const, date: today(), fertileEggs: Number(fertileEggs), removedFailedEggs: Number(removedEggs), notes: "" }
      : batchAction === "lockdown"
        ? { operationId: crypto.randomUUID(), type: "lockdown" as const, date: today() }
        : { operationId: crypto.randomUUID(), type: "hatch" as const, date: today(), hatchedCount: Number(hatchedCount), complete: true };
    const result = updateIncubationBatch(selectedBatch.id, operation);
    if (!result.ok) { setError(result.error); return; }
    refresh(); setMode(null);
  }
  function openOffspring(record: BreedingRecord, batch: IncubationBatch | null = null) {
    setSelectedRecord(record); setSelectedBatch(batch); setOffspringMode(batch ? "cohort" : "individuals");
    setOffspringCount(String(batch?.hatchedCount || 1)); setOffspringName(batch ? "Hatch cohort" : "Offspring");
    setError(""); setMode("offspring");
  }
  function saveOffspring() {
    if (!selectedRecord) return;
    const result = createOffspring({
      operationId: crypto.randomUUID(), breedingRecordId: selectedRecord.id,
      incubationBatchId: selectedBatch?.id ?? null, mode: offspringMode, count: Number(offspringCount),
      name: offspringName, speciesId: selectedRecord.speciesId, purposeIds: ["breeding"],
    });
    if (!result.ok) { setError(result.error); return; }
    refresh(); setMode(null);
  }

  return <section className="breeding-panel">
    <div className="breeding-heading"><div><span><Baby /></span><div><h2>Breeding, incubation & offspring</h2><p>One lifecycle foundation for expected births and poultry hatches.</p></div></div><button data-process-action className="primary" onClick={openBreeding}>Add breeding record</button></div>
    <div className="breeding-summary"><div><CalendarRange /><b>{records.length}</b><small>breeding records</small></div><div><Egg /><b>{batches.length}</b><small>incubation batches</small></div><div><Bird /><b>{generations.reduce((sum, item) => sum + item.count, 0)}</b><small>offspring generated</small></div></div>
    {records.length === 0 ? <p className="empty-records">No breeding records yet.</p> : <div className="breeding-records">{records.map((record) => {
      const recordBatches = batches.filter((batch) => batch.breedingRecordId === record.id);
      return <article key={record.id}><div><b>{speciesDefinition(record.speciesId)?.label} · {record.lifecycle === "poultry-hatch" ? "Hatch" : "Birth"}</b><small>Expected {record.expectedWindow.start} – {record.expectedWindow.end}</small></div><div className="breeding-actions">{record.lifecycle === "poultry-hatch" && <button onClick={() => openIncubation(record)}>Start incubation</button>}<button onClick={() => openOffspring(record)}>Create offspring</button></div>{recordBatches.map((batch) => <div className="batch-row" key={batch.id}><span>{batch.eggsSet} eggs · {batch.hatchedCount} hatched · {(hatchRate(batch) * 100).toFixed(0)}%</span>{[batch.incubatorRef, batch.brooderRef].filter((id): id is string => Boolean(id)).map((id) => <button key={id} onClick={() => openAsset(id)}>Open {equipment.find((item) => item.id === id)?.name ?? "asset"}</button>)}<button onClick={() => openBatch(batch)}>Update batch</button><button disabled={!batch.hatchedCount} onClick={() => openOffspring(record, batch)}>Create hatch cohort</button></div>)}</article>;
    })}</div>}
    {mode && <AccessibleDialog titleId="livestock-breeding-editor-title" onClose={() => setMode(null)} className="garden-modal breeding-form"><button type="button" className="modal-close" aria-label="Close breeding editor" onClick={() => setMode(null)}><X /></button><span className="eyebrow">Livestock breeding</span><h2 id="livestock-breeding-editor-title">{mode === "breeding" ? "Add breeding record" : mode === "incubation" ? "Start incubation batch" : mode === "batch" ? "Update incubation stage" : "Create offspring"}</h2>
      {mode === "breeding" && <div className="form-grid"><label>Lifecycle<select value={lifecycle} onChange={(event) => { const next = event.target.value as BreedingLifecycle; setLifecycle(next); const match = species.find((item) => item.poultry === (next === "poultry-hatch")); setSpeciesId(match?.id ?? ""); setDurationDays(""); setToleranceDays(next === "poultry-hatch" ? "1" : "3"); }}><option value="mammal-birth">Mammal birth</option><option value="poultry-hatch">Poultry hatch</option></select></label><label>Species<select value={speciesId} onChange={(event) => setSpeciesId(event.target.value)}>{species.filter((item) => item.poultry === (lifecycle === "poultry-hatch")).map((item) => <option value={item.id} key={item.id}>{item.label}</option>)}</select></label><label>Parent source<select value={parentType} onChange={(event) => { const next = event.target.value as typeof parentType; setParentType(next); setParentId(next === "animal" ? animals[0]?.id ?? "" : groups[0]?.id ?? ""); }}><option value="animal">Known parent animal</option><option value="group">Parent herd / flock</option></select></label><label>Parent<select value={parentId} onChange={(event) => setParentId(event.target.value)}>{parentType === "animal" ? eligibleAnimals.map((animal) => <option value={animal.id} key={animal.id}>{animal.name}</option>) : eligibleGroups.map((group) => <option value={group.id} key={group.id}>{group.name}</option>)}</select></label><label>Exposure / service date<input type="date" value={exposureDate} onChange={(event) => setExposureDate(event.target.value)} /></label><label>Expected duration days<input placeholder="Enter duration for this breeding" type="number" min="1" value={durationDays} onChange={(event) => setDurationDays(event.target.value)} /></label><label>Window tolerance days<input type="number" min="0" value={toleranceDays} onChange={(event) => setToleranceDays(event.target.value)} /></label><label className="wide"><input type="checkbox" checked={actionable} onChange={(event) => setActionable(event.target.checked)} /> Create actionable preparation task</label></div>}
      {mode === "incubation" && <div className="form-grid"><label>Eggs set<input type="number" min="1" value={eggsSet} onChange={(event) => setEggsSet(event.target.value)} /></label><label>Incubator asset<select value={incubatorRef} onChange={(event) => setIncubatorRef(event.target.value)}><option value="">Not linked</option>{equipment.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}</select></label><label>Brooder asset<select value={brooderRef} onChange={(event) => setBrooderRef(event.target.value)}><option value="">Not linked</option>{equipment.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}</select></label></div>}
      {mode === "batch" && <div className="form-grid"><label>Stage<select value={batchAction} onChange={(event) => setBatchAction(event.target.value as typeof batchAction)}><option value="candling">Candling / fertility</option><option value="lockdown">Lockdown</option><option value="hatch">Hatch complete</option></select></label>{batchAction === "candling" && <><label>Fertile eggs<input type="number" min="0" value={fertileEggs} onChange={(event) => setFertileEggs(event.target.value)} /></label><label>Removed / failed eggs<input type="number" min="0" value={removedEggs} onChange={(event) => setRemovedEggs(event.target.value)} /></label></>}{batchAction === "hatch" && <label>Hatched count<input type="number" min="0" value={hatchedCount} onChange={(event) => setHatchedCount(event.target.value)} /></label>}</div>}
      {mode === "offspring" && <div className="form-grid"><label>Tracking<select value={offspringMode} onChange={(event) => setOffspringMode(event.target.value as typeof offspringMode)}><option value="individuals">Individual records</option><option value="cohort">One cohort</option></select></label><label>Count<input type="number" min="1" value={offspringCount} onChange={(event) => setOffspringCount(event.target.value)} /></label><label>Name<input value={offspringName} onChange={(event) => setOffspringName(event.target.value)} /></label></div>}
      {error && <p className="form-error" role="alert">{error}</p>}<div className="modal-actions"><button type="button" onClick={() => setMode(null)}>Cancel</button><button data-process-action className="primary" onClick={mode === "breeding" ? saveBreeding : mode === "incubation" ? saveIncubation : mode === "batch" ? saveBatch : saveOffspring}>Save</button></div>
    </AccessibleDialog>}
  </section>;
}
