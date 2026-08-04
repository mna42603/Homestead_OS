import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, ArrowRightLeft, CirclePlus, HeartPulse, Search, Tag, Users, X } from "lucide-react";
import { AccessibleDialog } from "./components/AccessibleDialog";
import { synchronizeLivestockRecord } from "./moduleScheduleAdapters";
import {
  animalBreedLabel,
  animalSpeciesLabel,
  enabledSpecies,
  inventoryLivestockMigration,
  loadAnimalRecords,
  saveAnimalRecords,
  createIndividualAnimal,
  type AnimalIdentifier,
  type AnimalIdentity,
} from "./livestockDomain";
import { breedsForSpecies, purposeCatalog, speciesDefinition } from "./livestockCatalog";
import { getCapabilityState } from "./settingsRegistry";
import "./livestockGroups.css";
import { LivestockHealthPanel } from "./LivestockHealthPanel";
import { LivestockBreedingPanel } from "./LivestockBreedingPanel";
import { LivestockProductionPanel } from "./LivestockProductionPanel";
import { LivestockCarePanel } from "./LivestockCarePanel";
import { LivestockHousingPanel } from "./LivestockHousingPanel";
import { migrateLegacyPoultryRecords, type PoultryMigrationResult } from "./livestockMigration";
import {
  adjustLivestockCount,
  createLivestockGroup,
  currentGroupComposition,
  currentGroupCount,
  loadCountAdjustments,
  loadLivestockGroups,
  moveLivestockCount,
  promoteGroupMember,
  reconcileLivestock,
  type CountAdjustmentKind,
  type LivestockGroupType,
} from "./livestockGroups";

export type Animal = AnimalIdentity;

import { controlClass } from "./controlSystem";

const selectedPurposes = () => {
  const value = getCapabilityState("capability.production-purposes").value;
  const ids = Array.isArray(value) ? value : [];
  return purposeCatalog.filter((item) => ids.includes(item.id));
};

export function LivestockPage() {
  const [migrationResult, setMigrationResult] = useState<PoultryMigrationResult | null>(null);
  const [animals, setAnimals] = useState<AnimalIdentity[]>(loadAnimalRecords);
  const species = enabledSpecies();
  const purposes = selectedPurposes();
  const migration = inventoryLivestockMigration();
  const conflicts = [...migration.flatMap((item) => item.conflicts), ...(migrationResult?.conflicts ?? [])].filter((item, index, all) => all.findIndex((candidate) => candidate.sourceKey === item.sourceKey && candidate.recordId === item.recordId && candidate.code === item.code) === index);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("");
  const [adding, setAdding] = useState(false);
  const addIndividualTriggerRef = useRef<HTMLButtonElement>(null);
  const [name, setName] = useState("");
  const [speciesId, setSpeciesId] = useState(species[0]?.id ?? "");
  const [breedId, setBreedId] = useState("");
  const [purposeIds, setPurposeIds] = useState<string[]>([]);
  const [routineTitle, setRoutineTitle] = useState("");
  const [routineDate, setRoutineDate] = useState("");
  const [routineRepeat, setRoutineRepeat] = useState<"none" | "daily" | "weekly" | "monthly">("none");
  const [individualError, setIndividualError] = useState("");
  const [breedKind, setBreedKind] = useState<"catalog" | "mixed" | "unknown" | "other">("unknown");
  const [localBreedDescription, setLocalBreedDescription] = useState("");
  const [individualSex, setIndividualSex] = useState("Unknown");
  const [birthPrecision, setBirthPrecision] = useState<"exact" | "estimated" | "range" | "unknown">("unknown");
  const [birthExactDate, setBirthExactDate] = useState("");
  const [birthRangeStart, setBirthRangeStart] = useState("");
  const [birthRangeEnd, setBirthRangeEnd] = useState("");
  const [originKind, setOriginKind] = useState<"born-on-farm" | "purchased-farm" | "auction" | "rescue-transfer" | "other" | "unknown">("unknown");
  const [acquisitionDate, setAcquisitionDate] = useState("");
  const [sourceSnapshot, setSourceSnapshot] = useState("");
  const [birthReference, setBirthReference] = useState("");
  const [intakeLocation, setIntakeLocation] = useState("");
  const [intakeNotes, setIntakeNotes] = useState("");
  const [intakeIdentifiers, setIntakeIdentifiers] = useState<AnimalIdentifier[]>([]);
  const [groups, setGroups] = useState(loadLivestockGroups);
  const [adjustments, setAdjustments] = useState(loadCountAdjustments);
  const [addingGroup, setAddingGroup] = useState(false);
  const [groupName, setGroupName] = useState("");
  const [groupType, setGroupType] = useState<LivestockGroupType>("herd");
  const [groupSpeciesId, setGroupSpeciesId] = useState(species[0]?.id ?? "");
  const [groupBreedId, setGroupBreedId] = useState("");
  const [groupCount, setGroupCount] = useState("1");
  const [groupFemaleCount, setGroupFemaleCount] = useState("0");
  const [groupMaleCount, setGroupMaleCount] = useState("0");
  const [groupSource, setGroupSource] = useState("");
  const [groupLocation, setGroupLocation] = useState("");
  const [groupPurposeIds, setGroupPurposeIds] = useState<string[]>([]);
  const [groupAgeMinimum, setGroupAgeMinimum] = useState("");
  const [groupAgeMaximum, setGroupAgeMaximum] = useState("");
  const [groupAgeUnit, setGroupAgeUnit] = useState<"days" | "weeks" | "months" | "years">("months");
  const [groupHatchStart, setGroupHatchStart] = useState("");
  const [groupHatchEnd, setGroupHatchEnd] = useState("");
  const [groupRoutineTitle, setGroupRoutineTitle] = useState("");
  const [groupRoutineDate, setGroupRoutineDate] = useState("");
  const [actionGroupId, setActionGroupId] = useState<string | null>(null);
  const [groupAction, setGroupAction] = useState<"count" | "transfer" | "merge" | "split" | "promote">("count");
  const [countKind, setCountKind] = useState<Extract<CountAdjustmentKind, "birth" | "hatch" | "acquisition" | "mortality" | "sale" | "removal">>("acquisition");
  const [actionQuantity, setActionQuantity] = useState("1");
  const [actionSpeciesId, setActionSpeciesId] = useState("");
  const [actionBreedId, setActionBreedId] = useState("");
  const [targetGroupId, setTargetGroupId] = useState("");
  const [actionNote, setActionNote] = useState("");
  const [promotedName, setPromotedName] = useState("");
  const [promotedTag, setPromotedTag] = useState("");
  const [groupError, setGroupError] = useState("");

  useEffect(() => {
    const result = migrateLegacyPoultryRecords();
    const nextAnimals = loadAnimalRecords();
    const nextGroups = loadLivestockGroups();
    nextAnimals.forEach(synchronizeLivestockRecord);
    nextGroups.forEach(synchronizeLivestockRecord);
    setMigrationResult(result);
    setAnimals(nextAnimals);
    setGroups(nextGroups);
    setAdjustments(loadCountAdjustments());
  }, []);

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
  const groupBreeds = breedsForSpecies(groupSpeciesId);
  const selectedGroup = groups.find((group) => group.id === actionGroupId) ?? null;
  const selectedComposition = selectedGroup ? currentGroupComposition(selectedGroup.id, adjustments) : [];
  const reconciliation = reconcileLivestock(groups, adjustments, animals);

  function refreshGroups() {
    setGroups(loadLivestockGroups());
    setAdjustments(loadCountAdjustments());
    setAnimals(loadAnimalRecords());
  }

  function saveGroup() {
    const count = Number(groupCount);
    const female = Number(groupFemaleCount);
    const male = Number(groupMaleCount);
    const result = createLivestockGroup({
      name: groupName,
      groupType,
      composition: [{ speciesId: groupSpeciesId, breedId: groupBreedId || null, count }],
      sexDistribution: { female, male, unknown: count - female - male },
      ageRange: {
        minimum: groupAgeMinimum === "" ? null : Number(groupAgeMinimum),
        maximum: groupAgeMaximum === "" ? null : Number(groupAgeMaximum),
        unit: groupAgeUnit,
      },
      hatchRange: groupHatchStart || groupHatchEnd ? { start: groupHatchStart, end: groupHatchEnd } : null,
      purposeIds: groupPurposeIds,
      status: groupType === "treatment-cohort" ? "treatment" : groupType === "quarantine-cohort" ? "quarantine" : "active",
      source: groupSource.trim(),
      location: groupLocation.trim() || "Unassigned",
      careRoutines: groupRoutineTitle.trim() && groupRoutineDate ? [{
        id: crypto.randomUUID(),
        title: groupRoutineTitle.trim(),
        dueDate: groupRoutineDate,
        recurrence: "none",
        category: "care",
        enabled: true,
        outputType: "actionable",
      }] : [],
    }, { operationId: crypto.randomUUID() });
    if (!result.ok) { setGroupError(result.error); return; }
    synchronizeLivestockRecord(result.value);
    refreshGroups();
    setAddingGroup(false);
    setGroupName("");
    setGroupCount("1");
    setGroupFemaleCount("0");
    setGroupMaleCount("0");
    setGroupPurposeIds([]);
    setGroupSource("");
    setGroupLocation("");
    setGroupAgeMinimum("");
    setGroupAgeMaximum("");
    setGroupHatchStart("");
    setGroupHatchEnd("");
    setGroupRoutineTitle("");
    setGroupRoutineDate("");
    setGroupError("");
  }

  function openGroupAction(groupId: string) {
    const composition = currentGroupComposition(groupId, adjustments)[0];
    setActionGroupId(groupId);
    setGroupAction("count");
    setActionSpeciesId(composition?.speciesId ?? "");
    setActionBreedId(composition?.breedId ?? "");
    setTargetGroupId(groups.find((group) => group.id !== groupId && group.status !== "merged")?.id ?? "");
    setActionQuantity("1");
    setActionNote("");
    setPromotedName("");
    setPromotedTag("");
    setGroupError("");
  }

  function applyGroupAction() {
    if (!selectedGroup) return;
    const operationId = crypto.randomUUID();
    const quantity = Number(actionQuantity);
    const common = { operationId, speciesId: actionSpeciesId, breedId: actionBreedId || null, note: actionNote };
    const result = groupAction === "count"
      ? adjustLivestockCount({ ...common, groupId: selectedGroup.id, kind: countKind, quantity })
      : groupAction === "promote"
        ? promoteGroupMember({
          ...common,
          groupId: selectedGroup.id,
          animal: {
            name: promotedName,
            purposeIds: selectedGroup.purposeIds,
            tag: promotedTag,
            age: "Not recorded",
            sex: "Unknown",
            location: selectedGroup.location,
            weight: "Not recorded",
            status: "Healthy",
            careRoutines: selectedGroup.careRoutines,
          },
        })
        : moveLivestockCount({
          ...common,
          fromGroupId: selectedGroup.id,
          toGroupId: targetGroupId,
          quantity: groupAction === "merge" ? currentGroupCount(selectedGroup.id, adjustments) : quantity,
          kind: groupAction,
        });
    if (!result.ok) { setGroupError(result.error); return; }
    refreshGroups();
    setActionGroupId(null);
    setGroupError("");
  }

  function resetIndividual() {
    setName(""); setBreedId(""); setBreedKind("unknown"); setLocalBreedDescription(""); setPurposeIds([]); setIndividualSex("Unknown"); setBirthPrecision("unknown"); setBirthExactDate(""); setBirthRangeStart(""); setBirthRangeEnd(""); setOriginKind("unknown"); setAcquisitionDate(""); setSourceSnapshot(""); setBirthReference(""); setIntakeLocation(""); setIntakeNotes(""); setIntakeIdentifiers([]); setRoutineTitle(""); setRoutineDate(""); setRoutineRepeat("none"); setIndividualError("");
  }
  function save(keepOpen = false) {
    if (!speciesDefinition(speciesId) || !species.some((item) => item.id === speciesId)) { setIndividualError("Choose an enabled livestock species."); return; }
    const result = createIndividualAnimal({ name, speciesId, breedId: breedKind === "catalog" ? breedId || null : null, breedDetail: { kind: breedKind, description: localBreedDescription || null }, sex: individualSex, birth: { precision: birthPrecision, exactDate: birthExactDate || null, rangeStart: birthRangeStart || null, rangeEnd: birthRangeEnd || null }, origin: { kind: originKind, acquisitionDate: acquisitionDate || null, sourceSnapshot, birthReference: birthReference || null, recordedAt: new Date().toISOString() }, identifiers: intakeIdentifiers, purposeIds, location: intakeLocation, notes: intakeNotes }, animals);
    if (!result.ok) { setIndividualError(result.error); return; }
    const selectedSpecies = speciesDefinition(speciesId), poultryFieldsEnabled = getCapabilityState("capability.poultry-records").enabled;
    const animal: AnimalIdentity = { ...result.value, ...(selectedSpecies?.poultry && poultryFieldsEnabled ? { poultry: { layingStatus: "not-recorded" as const } } : {}), careRoutines: routineTitle.trim() && routineDate ? [{ id: crypto.randomUUID(), title: routineTitle.trim(), dueDate: routineDate, recurrence: routineRepeat, category: "care", enabled: true, outputType: "actionable" }] : [] };
    const next = [...animals, animal]; setAnimals(next); saveAnimalRecords(next); synchronizeLivestockRecord(animal);
    if (keepOpen) { resetIndividual(); return; }
    resetIndividual(); setAdding(false);
  }
  function addIntakeIdentifier() { setIntakeIdentifiers(current => [...current, { id: crypto.randomUUID(), type: "farm-ear-tag", value: "", color: null, issuingContext: null, state: "active", effectiveFrom: null, effectiveTo: null }]); }

  return <div className="livestock-page">
    <section className="page-title"><div><span className="eyebrow">Livestock</span><h1>Your animals</h1><p>Individual identities and group-managed animals with reconciled counts.</p></div><div className="module-page-actions"><a className="module-settings-link" href="#livestock/settings">Livestock settings</a><a href="#sales-ad">Create sales ad</a><button aria-label="Add livestock group" className={controlClass("secondary")} disabled={!species.length} onClick={() => { setGroupSpeciesId(species[0]?.id ?? ""); setAddingGroup(true); }}><Users />Add group</button><button ref={addIndividualTriggerRef} aria-label="Add individual livestock record" className={controlClass("primary")} disabled={!species.length} onClick={() => { setSpeciesId(species[0]?.id ?? ""); resetIndividual(); setAdding(true); }}><CirclePlus />Add individual</button></div></section>
    {!species.length && <p className="form-error" role="status">Choose at least one species in Homestead Settings before creating an animal. Existing records remain readable below.</p>}
    {migrationResult && (migrationResult.migratedAnimals + migrationResult.migratedGroups) > 0 && <p role="status">Migrated {migrationResult.migratedAnimals} Poultry animal{migrationResult.migratedAnimals === 1 ? "" : "s"} and {migrationResult.migratedGroups} flock{migrationResult.migratedGroups === 1 ? "" : "s"}. Legacy source records were preserved.</p>}
    {conflicts.length > 0 && <aside className="form-error" role="alert"><AlertTriangle /> {conflicts.length} legacy record conflict{conflicts.length === 1 ? "" : "s"} need review before migration. No source record was changed.</aside>}
    <div className="livestock-stats">
      <article><span className="stat-icon"><Tag /></span><div><small>Reconciled total</small><strong>{reconciliation.total}</strong><p>{reconciliation.individualTotal} individual · {reconciliation.groupTotal} group-managed</p></div></article>
      <article><span className="stat-icon green"><HeartPulse /></span><div><small>Health status</small><strong>{animals.filter((animal) => animal.status === "Healthy").length} healthy</strong><p>{animals.filter((animal) => animal.status !== "Healthy").length} needs watching</p></div></article>
      <article><div><small>Active groups</small><strong>{groups.filter((group) => group.status !== "closed" && group.status !== "merged").length}</strong><p>Herds, flocks, and cohorts</p></div></article>
      <article><div><small>Count integrity</small><strong>{reconciliation.invalidGroups.length ? "Review" : "Balanced"}</strong><p>{adjustments.length} immutable adjustments</p></div></article>
    </div>
    <section className="records-panel livestock-groups"><div className="records-heading"><div><h2>Groups and cohorts</h2><p>Counts are derived from immutable births, acquisitions, removals, movements, and promotions.</p></div></div>
      {groups.length === 0 && <p className="empty-records">No herds, flocks, or cohorts yet.</p>}
      {groups.map((group) => {
        const count = currentGroupCount(group.id, adjustments);
        const composition = currentGroupComposition(group.id, adjustments);
        return <article className="group-row" key={group.id}>
          <span className="group-avatar"><Users /></span>
          <div><h3>{group.name}</h3><p>{group.groupType.replaceAll("-", " ")} · {group.location}</p></div>
          <div><small>Count</small><b>{count}</b></div>
          <div><small>Composition</small><b>{composition.map((item) => speciesDefinition(item.speciesId)?.label + " " + item.count).join(", ") || "Empty"}</b></div>
          <div><small>Status / source</small><b>{group.status} · {group.source || "Not recorded"}</b></div>
          <button aria-label={`Record change for ${group.name}`} className={controlClass("secondary")} disabled={group.status === "merged" || group.status === "closed"} onClick={() => openGroupAction(group.id)}><ArrowRightLeft />Record change</button>
        </article>;
      })}
    </section>
    <LivestockHousingPanel />
    <LivestockHealthPanel />
    <LivestockBreedingPanel />
    <LivestockProductionPanel />
    <LivestockCarePanel />
    <section className="records-panel"><div className="records-heading"><div><h2>Animal records</h2><p>{visible.length} of {animals.length} animals</p></div><div className="record-tools"><label><Search /><input placeholder="Search name, tag, species, or breed" value={query} onChange={(event) => setQuery(event.target.value)} /></label><label><select aria-label="Filter species" value={filter} onChange={(event) => setFilter(event.target.value)}><option value="">All recorded species</option>{allFilterSpecies.map((item) => <option value={item.id} key={item.id}>{item.label}</option>)}</select></label></div></div>
      {visible.map((animal) => <button type="button" className="animal-row animal-row-link" key={animal.id} aria-label={`Open ${animal.name} animal record`} onClick={() => { sessionStorage.setItem("hearthland.open-animal", animal.id); window.location.hash = "animal-profile"; }}>
        <span className={"animal-avatar " + (animal.speciesId ?? "review")}>{animal.name[0]}</span>
        <div className="animal-name"><h3>{animal.name}</h3><p>{animal.tag || "No tag"} · {animalBreedLabel(animal)}</p></div>
        <div><small>Species</small><b>{animalSpeciesLabel(animal)}</b></div>
        <div><small>Age / sex</small><b>{animal.age} · {animal.sex}</b></div>
        <div><small>Location</small><b>{animal.location}</b></div>
        <div><small>Last weight</small><b>{animal.weight}</b></div>
        <span className={"status-pill " + animal.status.toLowerCase()}>{animal.status}</span>
      </button>)}
    </section>
    {adding && <AccessibleDialog titleId="livestock-animal-editor-title" onClose={() => setAdding(false)} openerRef={addIndividualTriggerRef} className="garden-modal"><button type="button" className="modal-close" aria-label="Close animal editor" onClick={() => setAdding(false)}><X /></button><span className="eyebrow">Individual livestock intake</span><h2 id="livestock-animal-editor-title">Add one animal</h2><p className="task-form-intro">Start with a working name and species. Unknown details stay visibly unknown and can be completed later.</p>
      <div className="form-grid"><label className="wide">Name or working label <span className="task-field-required">Required</span><input autoFocus value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Juniper or Ewe 104" /></label><label>Species <span className="task-field-required">Required</span><select value={speciesId} onChange={(event) => { setSpeciesId(event.target.value); setBreedId(""); setBreedKind("unknown"); }} required>{species.map((item) => <option value={item.id} key={item.id}>{item.label}</option>)}</select></label><label>Sex / gender<select value={individualSex} onChange={(event) => setIndividualSex(event.target.value)}><option>Unknown</option><option>Female</option><option>Male</option><option>Female intact</option><option>Male intact</option><option>Female spayed</option><option>Male neutered</option><option>Other / species-specific</option></select></label></div>
      <details className="livestock-editor-advanced"><summary>Add identity, origin, and care details (optional)</summary><p>Use only details you know. Saving this record never adds a breed, tag, or source to a shared catalog.</p><div className="form-grid">
        <label>Breed record<select aria-label="Breed record type" value={breedKind} onChange={(event) => { setBreedKind(event.target.value as typeof breedKind); setBreedId(""); }}><option value="unknown">Unknown</option><option value="catalog">Choose saved breed</option><option value="mixed">Mixed breed</option><option value="other">Other / not listed</option></select></label>
        {breedKind === "catalog" && <label>Saved breed<select aria-label="Saved breed" value={breedId} onChange={(event) => setBreedId(event.target.value)}><option value="">Choose breed</option>{breeds.map((item) => <option value={item.id} key={item.id}>{item.label}</option>)}</select></label>}
        {breedKind === "other" && <label>Local breed description<input aria-label="Local breed description" value={localBreedDescription} onChange={(event) => setLocalBreedDescription(event.target.value)} placeholder="e.g. local Katahdin/Dorper cross" /></label>}
        <label>Birth information<select aria-label="Birth date precision" value={birthPrecision} onChange={(event) => setBirthPrecision(event.target.value as typeof birthPrecision)}><option value="unknown">Unknown</option><option value="exact">Exact date</option><option value="estimated">Estimated date</option><option value="range">Date range</option></select></label>
        {(birthPrecision === "exact" || birthPrecision === "estimated") && <label>{birthPrecision === "estimated" ? "Estimated birth date" : "Birth date"}<input type="date" value={birthExactDate} onChange={(event) => setBirthExactDate(event.target.value)} /></label>}
        {birthPrecision === "range" && <><label>Earliest birth date<input type="date" value={birthRangeStart} onChange={(event) => setBirthRangeStart(event.target.value)} /></label><label>Latest birth date<input type="date" value={birthRangeEnd} onChange={(event) => setBirthRangeEnd(event.target.value)} /></label></>}
        <label>Origin<select aria-label="Animal origin" value={originKind} onChange={(event) => setOriginKind(event.target.value as typeof originKind)}><option value="unknown">Not recorded yet</option><option value="born-on-farm">Born on this farm</option><option value="purchased-farm">Purchased from another farm</option><option value="auction">Auction</option><option value="rescue-transfer">Rescue or transfer</option><option value="other">Other origin</option></select></label>
        {originKind === "born-on-farm" && <label>Birth or hatch origin reference<input aria-label="Birth or hatch origin reference" value={birthReference} onChange={(event) => setBirthReference(event.target.value)} placeholder="e.g. Spring 2026 lambing" /></label>}
        {originKind !== "born-on-farm" && originKind !== "unknown" && <label>Acquisition date<input type="date" value={acquisitionDate} onChange={(event) => setAcquisitionDate(event.target.value)} /></label>}
        {originKind !== "unknown" && <label>Source snapshot <span className="task-field-optional">Optional</span><input aria-label="Origin source snapshot" value={sourceSnapshot} onChange={(event) => setSourceSnapshot(event.target.value)} placeholder="Farm, seller, auction, or transfer point" /><small>This text remains with this intake even if the source display changes later.</small></label>}
        <label>Current location <span className="task-field-optional">Optional</span><input value={intakeLocation} onChange={(event) => setIntakeLocation(event.target.value)} placeholder="e.g. North pasture" /></label>
      </div>
      <section className="event-plan-stage"><h3>Identifiers <span className="task-field-optional">Optional</span></h3><p>Add tags, RFID, tattoos, or registration numbers only when known. An active value is checked in its issuing context.</p>{intakeIdentifiers.map((identifier, index) => <div className="form-grid" key={identifier.id}><label>Identifier type<select value={identifier.type} onChange={(event) => setIntakeIdentifiers(current => current.map(item => item.id === identifier.id ? { ...item, type: event.target.value as AnimalIdentifier["type"] } : item))}><option value="farm-ear-tag">Farm ear tag</option><option value="official-tag">Official tag</option><option value="rfid">RFID</option><option value="tattoo">Tattoo</option><option value="registration-number">Registration number</option><option value="other">Other</option></select></label><label>Value<input aria-label={`Identifier ${index + 1} value`} value={identifier.value} onChange={(event) => setIntakeIdentifiers(current => current.map(item => item.id === identifier.id ? { ...item, value: event.target.value } : item))} /></label><label>Color <span className="task-field-optional">Optional</span><input value={identifier.color ?? ""} onChange={(event) => setIntakeIdentifiers(current => current.map(item => item.id === identifier.id ? { ...item, color: event.target.value || null } : item))} /></label><label>Issuing context <span className="task-field-optional">Optional</span><input value={identifier.issuingContext ?? ""} onChange={(event) => setIntakeIdentifiers(current => current.map(item => item.id === identifier.id ? { ...item, issuingContext: event.target.value || null } : item))} placeholder="e.g. farm name" /></label><label>State<select value={identifier.state} onChange={(event) => setIntakeIdentifiers(current => current.map(item => item.id === identifier.id ? { ...item, state: event.target.value as AnimalIdentifier["state"] } : item))}><option value="active">Active</option><option value="replaced">Replaced</option><option value="lost">Lost</option></select></label><label>Effective from <span className="task-field-optional">Optional</span><input type="date" value={identifier.effectiveFrom ?? ""} onChange={(event) => setIntakeIdentifiers(current => current.map(item => item.id === identifier.id ? { ...item, effectiveFrom: event.target.value || null } : item))} /></label><label>Effective to <span className="task-field-optional">Optional</span><input type="date" value={identifier.effectiveTo ?? ""} onChange={(event) => setIntakeIdentifiers(current => current.map(item => item.id === identifier.id ? { ...item, effectiveTo: event.target.value || null } : item))} /></label><button type="button" className={controlClass("secondary", "compact")} aria-label={`Remove identifier ${index + 1}`} onClick={() => setIntakeIdentifiers(current => current.filter(item => item.id !== identifier.id))}>Remove identifier</button></div>)}<button type="button" className={controlClass("secondary", "compact")} onClick={addIntakeIdentifier}>Add identifier</button></section>
      {purposes.length > 0 && <fieldset><legend>Purposes</legend>{purposes.map((item) => <label key={item.id}><input type="checkbox" checked={purposeIds.includes(item.id)} onChange={() => setPurposeIds((current) => current.includes(item.id) ? current.filter((id) => id !== item.id) : [...current, item.id])} /> {item.label}</label>)}</fieldset>}
      <label>Initial notes <span className="task-field-optional">Optional</span><textarea value={intakeNotes} onChange={(event) => setIntakeNotes(event.target.value)} placeholder="Distinguishing marks or intake notes" /></label><label>First care reminder <span className="task-field-optional">Optional</span><input value={routineTitle} onChange={(event) => setRoutineTitle(event.target.value)} placeholder="e.g. Weigh-in" /></label><label>First care date<input type="date" value={routineDate} onChange={(event) => setRoutineDate(event.target.value)} /></label><label>Care repeats<select value={routineRepeat} onChange={(event) => setRoutineRepeat(event.target.value as typeof routineRepeat)}><option value="none">Does not repeat</option><option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option></select></label></details>
      {individualError && <p className="form-error" role="alert">{individualError}</p>}<div className="modal-actions"><button type="button" className={controlClass("secondary")} onClick={() => setAdding(false)}>Cancel</button><button type="button" className={controlClass("secondary")} disabled={!name.trim() || !speciesId} onClick={() => save(true)}>Save and add another</button><button type="button" className={controlClass("primary")} disabled={!name.trim() || !speciesId} onClick={() => save()}>Save animal</button></div>
    </AccessibleDialog>}    {addingGroup && <AccessibleDialog titleId="livestock-group-editor-title" onClose={() => setAddingGroup(false)} className="garden-modal"><button type="button" className="modal-close" aria-label="Close group editor" onClick={() => setAddingGroup(false)}><X /></button><span className="eyebrow">Group tracking</span><h2 id="livestock-group-editor-title">Add a herd, flock, or cohort</h2>
      <div className="form-grid">
        <label className="wide">Group name<input autoFocus value={groupName} onChange={(event) => setGroupName(event.target.value)} /></label>
        <label>Type<select value={groupType} onChange={(event) => setGroupType(event.target.value as LivestockGroupType)}><option value="herd">Herd</option><option value="flock">Flock</option><option value="breeding-group">Breeding group</option><option value="production-group">Production group</option><option value="treatment-cohort">Treatment cohort</option><option value="quarantine-cohort">Quarantine cohort</option></select></label>
        <label>Species<select value={groupSpeciesId} onChange={(event) => { setGroupSpeciesId(event.target.value); setGroupBreedId(""); }}>{species.map((item) => <option value={item.id} key={item.id}>{item.label}</option>)}</select></label>
        <label>Breed<select value={groupBreedId} onChange={(event) => setGroupBreedId(event.target.value)}><option value="">Mixed / not recorded</option>{groupBreeds.map((item) => <option value={item.id} key={item.id}>{item.label}</option>)}</select></label>
        <label>Opening count<input type="number" min="1" step="1" value={groupCount} onChange={(event) => setGroupCount(event.target.value)} /></label>
        <label>Female count<input type="number" min="0" step="1" value={groupFemaleCount} onChange={(event) => setGroupFemaleCount(event.target.value)} /></label>
        <label>Male count<input type="number" min="0" step="1" value={groupMaleCount} onChange={(event) => setGroupMaleCount(event.target.value)} /></label>
        <label>Source<input value={groupSource} onChange={(event) => setGroupSource(event.target.value)} placeholder="Opening inventory, purchase…" /></label>
        <label>Location<input value={groupLocation} onChange={(event) => setGroupLocation(event.target.value)} /></label>
        <label>Youngest age<input type="number" min="0" value={groupAgeMinimum} onChange={(event) => setGroupAgeMinimum(event.target.value)} /></label>
        <label>Oldest age<input type="number" min="0" value={groupAgeMaximum} onChange={(event) => setGroupAgeMaximum(event.target.value)} /></label>
        <label>Age unit<select value={groupAgeUnit} onChange={(event) => setGroupAgeUnit(event.target.value as typeof groupAgeUnit)}><option value="days">Days</option><option value="weeks">Weeks</option><option value="months">Months</option><option value="years">Years</option></select></label>
        {speciesDefinition(groupSpeciesId)?.poultry && <><label>Earliest hatch date<input type="date" value={groupHatchStart} onChange={(event) => setGroupHatchStart(event.target.value)} /></label><label>Latest hatch date<input type="date" value={groupHatchEnd} onChange={(event) => setGroupHatchEnd(event.target.value)} /></label></>}
        <label>First care reminder<input value={groupRoutineTitle} onChange={(event) => setGroupRoutineTitle(event.target.value)} placeholder="Optional" /></label>
        <label>Care date<input type="date" value={groupRoutineDate} onChange={(event) => setGroupRoutineDate(event.target.value)} /></label>
      </div>
      {purposes.length > 0 && <fieldset><legend>Purposes</legend>{purposes.map((item) => <label key={item.id}><input type="checkbox" checked={groupPurposeIds.includes(item.id)} onChange={() => setGroupPurposeIds((current) => current.includes(item.id) ? current.filter((id) => id !== item.id) : [...current, item.id])} /> {item.label}</label>)}</fieldset>}
      {groupError && <p className="form-error" role="alert">{groupError}</p>}
      <div className="modal-actions"><button type="button" className={controlClass("secondary")} onClick={() => setAddingGroup(false)}>Cancel</button><button className={controlClass("primary")} disabled={!groupName.trim() || !groupSpeciesId} onClick={saveGroup}>Save group</button></div>
    </AccessibleDialog>}
    {selectedGroup && <AccessibleDialog titleId="livestock-count-adjustment-title" onClose={() => setActionGroupId(null)} className="garden-modal"><button type="button" className="modal-close" aria-label="Close count adjustment editor" onClick={() => setActionGroupId(null)}><X /></button><span className="eyebrow">Count integrity</span><h2 id="livestock-count-adjustment-title">Record change for {selectedGroup.name}</h2>
      <div className="form-grid">
        <label>Workflow<select value={groupAction} onChange={(event) => setGroupAction(event.target.value as typeof groupAction)}><option value="count">Birth, acquisition, or removal</option><option value="transfer">Transfer</option><option value="split">Split into another group</option><option value="merge">Merge into another group</option><option value="promote">Promote to individual</option></select></label>
        {groupAction === "count" && <label>Change<select value={countKind} onChange={(event) => setCountKind(event.target.value as typeof countKind)}><option value="birth">Birth</option><option value="hatch">Hatch</option><option value="acquisition">Acquisition</option><option value="mortality">Mortality</option><option value="sale">Sale</option><option value="removal">Other removal</option></select></label>}
        <label>Species / breed<select value={actionSpeciesId + ":" + actionBreedId} onChange={(event) => { const [nextSpecies, nextBreed] = event.target.value.split(":"); setActionSpeciesId(nextSpecies); setActionBreedId(nextBreed); }}>{selectedComposition.map((item) => <option value={item.speciesId + ":" + (item.breedId ?? "")} key={item.speciesId + ":" + item.breedId}>{speciesDefinition(item.speciesId)?.label} · {item.count}</option>)}</select></label>
        {groupAction !== "promote" && groupAction !== "merge" && <label>Quantity<input type="number" min="1" step="1" value={actionQuantity} onChange={(event) => setActionQuantity(event.target.value)} /></label>}
        {groupAction === "merge" && <p className="wide">All {currentGroupCount(selectedGroup.id, adjustments)} group-managed animals will move to the destination.</p>}
        {(groupAction === "transfer" || groupAction === "split" || groupAction === "merge") && <label>Destination<select value={targetGroupId} onChange={(event) => setTargetGroupId(event.target.value)}>{groups.filter((group) => group.id !== selectedGroup.id && group.status !== "merged" && group.status !== "closed").map((group) => <option value={group.id} key={group.id}>{group.name}</option>)}</select></label>}
        {groupAction === "promote" && <><label>Individual name<input value={promotedName} onChange={(event) => setPromotedName(event.target.value)} /></label><label>Tag / band<input value={promotedTag} onChange={(event) => setPromotedTag(event.target.value)} /></label></>}
        <label className="wide">Note<input value={actionNote} onChange={(event) => setActionNote(event.target.value)} /></label>
      </div>
      {groupError && <p className="form-error" role="alert">{groupError}</p>}
      <div className="modal-actions"><button type="button" className={controlClass("secondary")} onClick={() => setActionGroupId(null)}>Cancel</button><button className={controlClass("primary")} disabled={!actionSpeciesId || (groupAction === "promote" ? !promotedName.trim() : !Number(actionQuantity))} onClick={applyGroupAction}>Record adjustment</button></div>
    </AccessibleDialog>}
  </div>;
}

