import { productionDataPlatform } from "./dataPlatformRuntime";
import { PendingSaveRecovery } from "./PendingSaveRecovery";
import { synchronizeMeatProcessingTargets } from "./livestockProduction";
import { dateOnlyFromLocalDate } from "./canonicalValues";
import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, ArrowRightLeft, Users, X } from "lucide-react";
import { AccessibleDialog } from "./components/AccessibleDialog";
import { synchronizeLivestockRecord } from "./moduleScheduleAdapters";
import {
  animalBreedLabel,
  animalDisplayStatus,
  animalSpeciesLabel,
  enabledSpecies,
  inventoryLivestockMigration,
  isAnimalArchived,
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
import "./livestockHaven.css";
import "./livestockEntry.css";
import "./calmModule.css";
import "./animalProfile.css";
import { bulkIdentificationQueue, createBulkAcquisition, markBulkIdentificationProgress } from "./livestockBulkIntake";
import { livestockHealthPermission } from "./livestockHealth";
import { loadSessionAccount } from "./userAccounts";
import { listLocations, sessionLocationViewer } from "./landModel";
import { logLivestockCare, type CareAction, type CareSubject } from "./livestockCareLog";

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
  const [showArchived, setShowArchived] = useState(false);
  const [adding, setAdding] = useState(false);
  const addIndividualTriggerRef = useRef<HTMLButtonElement>(null);
  const logCareTriggerRef = useRef<HTMLButtonElement>(null);
  const [loggingCare, setLoggingCare] = useState(false);
  const [careSubject, setCareSubject] = useState<CareSubject | null>(null);
  const [careAction, setCareAction] = useState<CareAction>("Checked");
  const [careNote, setCareNote] = useState("");
  const [careDate, setCareDate] = useState(() => dateOnlyFromLocalDate(new Date()));
  const [careWeight, setCareWeight] = useState("");
  const [carePhoto, setCarePhoto] = useState("");
  const [careFollowUpTitle, setCareFollowUpTitle] = useState("");
  const [careFollowUpDate, setCareFollowUpDate] = useState("");
  const [careLocationId, setCareLocationId] = useState("");
  const [careError, setCareError] = useState("");
  const [addKind, setAddKind] = useState<"individual" | "group">("individual");
  const healthAccess = livestockHealthPermission(loadSessionAccount(), "view").allowed;
  const locations = listLocations({ viewer: sessionLocationViewer() });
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
  const [groupSaving,setGroupSaving]=useState(false),[groupRetry,setGroupRetry]=useState(false);
  const groupSaveLock=useRef(false);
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
  const [groupAcquisitionDate, setGroupAcquisitionDate] = useState(() => dateOnlyFromLocalDate(new Date()));
  const [groupOrigin, setGroupOrigin] = useState<"purchased-farm" | "auction" | "rescue-transfer" | "other">("purchased-farm");
  const [groupBreedState, setGroupBreedState] = useState<"catalog" | "mixed" | "unknown" | "other">("unknown");
  const [groupOtherBreed, setGroupOtherBreed] = useState("");
  const [groupBirthSummary, setGroupBirthSummary] = useState("Unknown");
  const [groupTagRangeEnabled, setGroupTagRangeEnabled] = useState(false);
  const [groupTagPrefix, setGroupTagPrefix] = useState("");
  const [groupTagStart, setGroupTagStart] = useState("");
  const [groupTagEnd, setGroupTagEnd] = useState("");
  const [groupTagPadding, setGroupTagPadding] = useState("0");
  const [groupTagColor, setGroupTagColor] = useState("");
  const [groupTagContext, setGroupTagContext] = useState("");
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
    synchronizeMeatProcessingTargets();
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
    if (!showArchived && isAnimalArchived(animal)) return false;
    const matchesSpecies = !filter || animal.speciesId === filter;
    const haystack = [
      animal.name,
      animal.tag,
      animalSpeciesLabel(animal),
      animalBreedLabel(animal),
    ].join(" ").toLowerCase();
    return matchesSpecies && haystack.includes(query.toLowerCase());
  }), [animals, filter, query, showArchived]);
  const visibleGroups = useMemo(() => groups.filter((group) => {
    if (group.status === "merged" || group.status === "closed") return false;
    const composition = currentGroupComposition(group.id, adjustments);
    const matchesSpecies = !filter || composition.some((item) => item.speciesId === filter) || group.composition.some((item) => item.speciesId === filter);
    return matchesSpecies && group.name.toLowerCase().includes(query.toLowerCase());
  }), [groups, adjustments, filter, query]);
  const watchingCount = animals.filter((animal) => !isAnimalArchived(animal) && (animal.status !== "Healthy" || animalDisplayStatus(animal) !== "Healthy")).length + groups.filter((group) => group.status === "treatment" || group.status === "quarantine").length;
  const breeds = breedsForSpecies(speciesId);
  const groupBreeds = breedsForSpecies(groupSpeciesId);
  const selectedGroup = groups.find((group) => group.id === actionGroupId) ?? null;
  const selectedComposition = selectedGroup ? currentGroupComposition(selectedGroup.id, adjustments) : [];
  const reconciliation = reconcileLivestock(groups, adjustments, animals);
  const animalTotal = reconciliation.groupTotal + animals.filter((animal) => !isAnimalArchived(animal)).length;

  function refreshGroups() {
    const nextGroups = loadLivestockGroups();
    nextGroups.forEach(synchronizeLivestockRecord);
    synchronizeMeatProcessingTargets();
    setGroups(nextGroups);
    setAdjustments(loadCountAdjustments());
    setAnimals(loadAnimalRecords());
  }

  useEffect(() => {
    window.addEventListener("hearthland-livestock-change", refreshGroups);
    return () => window.removeEventListener("hearthland-livestock-change", refreshGroups);
  }, []);

  function resetBulkGroup() {
    setGroupName(""); setGroupCount("1"); setGroupFemaleCount("0"); setGroupMaleCount("0"); setGroupPurposeIds([]); setGroupSource(""); setGroupLocation(""); setGroupAgeMinimum(""); setGroupAgeMaximum(""); setGroupHatchStart(""); setGroupHatchEnd(""); setGroupRoutineTitle(""); setGroupRoutineDate(""); setGroupAcquisitionDate(dateOnlyFromLocalDate(new Date())); setGroupOrigin("purchased-farm"); setGroupBreedState("unknown"); setGroupBreedId(""); setGroupOtherBreed(""); setGroupBirthSummary("Unknown"); setGroupTagRangeEnabled(false); setGroupTagPrefix(""); setGroupTagStart(""); setGroupTagEnd(""); setGroupTagPadding("0"); setGroupTagColor(""); setGroupTagContext(""); setGroupError("");
  }
  const finishGroupSave=()=>{refreshGroups();setAddingGroup(false);setAdding(false);resetBulkGroup();setGroupRetry(false);};
  async function retryGroupSave(){
    if(groupSaveLock.current)return;groupSaveLock.current=true;setGroupSaving(true);
    try{await productionDataPlatform.retryWrites();finishGroupSave();}
    catch(reason){setGroupError(reason instanceof Error?reason.message:"The group save is still pending.");}
    finally{groupSaveLock.current=false;setGroupSaving(false);}
  }
  async function saveGroup() {
    if(groupSaveLock.current||groupRetry)return;
    groupSaveLock.current=true;setGroupSaving(true);setGroupError("");let staged=false;
    try{await productionDataPlatform.runAtomic(()=>{
    const count = Number(groupCount), female = Number(groupFemaleCount), male = Number(groupMaleCount);
    const tagRange = groupTagRangeEnabled ? { prefix: groupTagPrefix, start: Number(groupTagStart), end: Number(groupTagEnd), suffix: "", padding: Number(groupTagPadding), color: groupTagColor || null, type: "farm-ear-tag" as const, issuingContext: groupTagContext || null, skippedNumbers: [] } : null;
    const result = createBulkAcquisition({ operationId: crypto.randomUUID(), name: groupName, groupType, speciesId: groupSpeciesId, breedId: groupBreedState === "catalog" ? groupBreedId || null : null, quantity: count, sexDistribution: { female, male, unknown: count - female - male }, ageRange: { minimum: groupAgeMinimum === "" ? null : Number(groupAgeMinimum), maximum: groupAgeMaximum === "" ? null : Number(groupAgeMaximum), unit: groupAgeUnit }, hatchRange: speciesDefinition(groupSpeciesId)?.poultry && (groupHatchStart || groupHatchEnd) ? { start: groupHatchStart, end: groupHatchEnd } : null, firstCare: groupRoutineTitle.trim() || groupRoutineDate ? { title: groupRoutineTitle, dueDate: groupRoutineDate } : undefined, purposeIds: groupPurposeIds, status: groupType === "treatment-cohort" ? "treatment" : groupType === "quarantine-cohort" ? "quarantine" : "active", location: groupLocation, acquisition: { acquisitionDate: groupAcquisitionDate, origin: groupOrigin, sourceSnapshot: groupSource.trim() || "Not recorded yet", breedState: groupBreedState, localBreedDescription: groupOtherBreed || null, birthSummary: groupBirthSummary || "Unknown", identificationStage: "group-managed", tagRange, notes: "" } });
      if(!result.ok)throw new Error(result.error);
      synchronizeLivestockRecord(result.value);staged=true;
    });finishGroupSave();}
    catch(reason){setGroupRetry(staged&&productionDataPlatform.hasPendingWrites);setGroupError(reason instanceof Error?reason.message:"The group could not be saved. Your entry is still here.");}
    finally{groupSaveLock.current=false;setGroupSaving(false);}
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
    const operationId = crypto.randomUUID(), quantity = Number(actionQuantity), common = { operationId, speciesId: actionSpeciesId, breedId: actionBreedId || null, note: actionNote };
    if (groupAction === "promote") {
      const draft = createIndividualAnimal({ name: promotedName, speciesId: actionSpeciesId, breedId: actionBreedId || null, breedDetail: { kind: actionBreedId ? "catalog" : "unknown", description: null }, sex: "Unknown", birth: { precision: "unknown", exactDate: null, rangeStart: null, rangeEnd: null }, origin: selectedGroup.bulkAcquisition ? { kind: selectedGroup.bulkAcquisition.origin, acquisitionDate: selectedGroup.bulkAcquisition.acquisitionDate, sourceSnapshot: selectedGroup.bulkAcquisition.sourceSnapshot, birthReference: null, recordedAt: new Date().toISOString() } : { kind: "unknown", acquisitionDate: null, sourceSnapshot: "", birthReference: null, recordedAt: new Date().toISOString() }, identifiers: promotedTag.trim() ? [{ id: crypto.randomUUID(), type: "farm-ear-tag", value: promotedTag.trim(), color: null, issuingContext: selectedGroup.bulkAcquisition?.tagRange?.issuingContext ?? null, state: "active", effectiveFrom: null, effectiveTo: null }] : [], purposeIds: selectedGroup.purposeIds, location: selectedGroup.location }, animals);
      if (!draft.ok) { setGroupError(draft.error); return; }
      const { schemaVersion: _schemaVersion, trackingMode: _trackingMode, speciesId: _speciesId, breedId: _breedId, ...promoted } = draft.value;
      const result = promoteGroupMember({ ...common, groupId: selectedGroup.id, animal: promoted });
      if (!result.ok) { setGroupError(result.error); return; }
      markBulkIdentificationProgress(selectedGroup.id); refreshGroups(); setActionGroupId(null); setGroupError(""); return;
    }
    const result = groupAction === "count" ? adjustLivestockCount({ ...common, groupId: selectedGroup.id, kind: countKind, quantity }) : moveLivestockCount({ ...common, fromGroupId: selectedGroup.id, toGroupId: targetGroupId, quantity: groupAction === "merge" ? currentGroupCount(selectedGroup.id, adjustments) : quantity, kind: groupAction });
    if (!result.ok) { setGroupError(result.error); return; }
    refreshGroups(); setActionGroupId(null); setGroupError("");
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

  function openLogCare(subject?: CareSubject) {
    setCareSubject(subject ?? (animals[0] ? { type: "animal", id: animals[0].id } : groups[0] ? { type: "group", id: groups[0].id } : null));
    setCareAction("Checked");
    setCareNote("");
    setCareDate(dateOnlyFromLocalDate(new Date()));
    setCareWeight("");
    setCarePhoto("");
    setCareFollowUpTitle("");
    setCareFollowUpDate("");
    setCareLocationId(locations[0]?.id ?? "");
    setCareError("");
    setLoggingCare(true);
  }
  function saveCare() {
    if (!careSubject) { setCareError("Choose an animal or flock."); return; }
    if (careAction === "Medicine" && !healthAccess) { setCareError("Medicine records need livestock health access."); return; }
    const result = logLivestockCare({
      subject: careSubject,
      action: careAction,
      note: careNote,
      date: careDate,
      weight: careWeight,
      photoName: carePhoto,
      followUpTitle: careFollowUpTitle,
      followUpDate: careFollowUpDate,
      locationId: careLocationId,
    });
    if (!result.ok) { setCareError(result.error); return; }
    setAnimals(loadAnimalRecords());
    refreshGroups();
    setLoggingCare(false);
  }

  return <div className="livestock-page calm-module">
    <section className="page-title"><div><span className="eyebrow">LIVESTOCK</span><h1>Animals</h1><p className="calm-summary">{animalTotal} animal{animalTotal === 1 ? "" : "s"}{watchingCount ? ` · ${watchingCount} needs a look` : ""}</p></div><div className="calm-actions"><button ref={logCareTriggerRef} type="button" className="calm-primary" onClick={() => openLogCare()}>Log care</button><button ref={addIndividualTriggerRef} aria-label="Add individual livestock record" type="button" className="calm-secondary" disabled={!species.length} onClick={() => { setAddKind("individual"); setSpeciesId(species[0]?.id ?? ""); resetIndividual(); resetBulkGroup(); setGroupSpeciesId(species[0]?.id ?? ""); setAdding(true); }}>Add animal</button></div></section>
    {!species.length && <section className="livestock-onboarding" role="status"><h2>Choose livestock species to get started</h2><p>Animal records stay readable. Enable at least one species in Livestock settings before adding a group or individual.</p><a className="primary" href="#livestock/settings/species">Open Livestock settings</a></section>}
    {species.length > 0 && <div className="calm-pills livestock-species-chips" role="group" aria-label="Filter animal records by species"><button type="button" aria-pressed={!filter} onClick={() => setFilter("")}>All</button>{allFilterSpecies.map((item) => <button type="button" key={item.id} aria-pressed={filter === item.id} onClick={() => setFilter(item.id)}>{item.label}</button>)}</div>}
    {animals.some(isAnimalArchived) && <label className="animal-archive-toggle"><input type="checkbox" checked={showArchived} onChange={(event) => setShowArchived(event.target.checked)} /> Show archived</label>}
    {migrationResult && (migrationResult.migratedAnimals + migrationResult.migratedGroups) > 0 && <p role="status">Migrated {migrationResult.migratedAnimals} Poultry animal{migrationResult.migratedAnimals === 1 ? "" : "s"} and {migrationResult.migratedGroups} flock{migrationResult.migratedGroups === 1 ? "" : "s"}. Legacy source records were preserved.</p>}
    {conflicts.length > 0 && <aside className="form-error" role="alert"><AlertTriangle /> {conflicts.length} legacy record conflict{conflicts.length === 1 ? "" : "s"} need review before migration. No source record was changed.</aside>}
    <section className="calm-list livestock-records-first" aria-label="Animals and flocks">
      {filter && visible.length === 0 && visibleGroups.length === 0 && <section className="livestock-onboarding" role="status"><h2>No {speciesDefinition(filter)?.label ?? "matching"} records</h2><p>This species filter has no animal records yet. Add an animal or review Livestock settings.</p><a className="primary" href="#livestock/settings/species">Open Livestock settings</a></section>}
      {visible.map((animal) => <button type="button" className="calm-row animal-row animal-row-link" key={animal.id} aria-label={`Open ${animal.name} animal record`} onClick={() => { sessionStorage.setItem("hearthland.open-animal", animal.id); window.location.hash = "animal-profile"; }}>
        <span className={"calm-icon animal-avatar " + (animal.speciesId ?? "review")}>{animal.name[0]}</span>
        <span><b>{animal.name}</b><small>{animalSpeciesLabel(animal)} · {animal.location || "No location yet"}</small></span>
        <span className={"calm-status status-pill " + animalDisplayStatus(animal).toLowerCase()}>{animalDisplayStatus(animal)}</span>
      </button>)}
      {visibleGroups.map((group) => {
        const count = currentGroupCount(group.id, adjustments);
        const composition = currentGroupComposition(group.id, adjustments);
        const kindLabel = composition.map((item) => `${item.count} ${speciesDefinition(item.speciesId)?.label?.toLowerCase() ?? "animals"}`).join(", ") || `${count} animals`;
        return <button type="button" className="calm-row group-row" key={group.id} aria-label={`Open ${group.name} group record`} onClick={() => openGroupAction(group.id)}>
          <span className="calm-icon group-avatar"><Users /></span>
          <span><b>{group.name}</b><small>{kindLabel} · {group.location || "No location yet"}</small></span>
          <span className="calm-status">{group.status === "active" ? "Healthy" : group.status}</span>
        </button>;
      })}
      {!visible.length && !visibleGroups.length && !filter && <p className="calm-empty">No animals yet. Add an animal to start the list.</p>}
    </section>
    <details className="calm-disclosure">
      <summary>More for animals<small>Groups, housing, breeding, production</small></summary>
      <p><a className="module-settings-link" href="#livestock/settings">Livestock settings</a> · <a href="#sales-ad">Create sales ad</a></p>
      <button aria-label="Add livestock group" className={controlClass("secondary")} disabled={!species.length} onClick={() => { setGroupSpeciesId(species[0]?.id ?? ""); resetBulkGroup(); setAddingGroup(true); }}><Users />Add group</button>
      <section className="records-panel livestock-groups"><div className="records-heading"><div><h2>Groups and cohorts</h2><p>Counts are derived from immutable births, acquisitions, removals, movements, and promotions.</p></div></div>
      {groups.length === 0 && <p className="empty-records">No herds, flocks, or cohorts yet.</p>}
      {groups.map((group) => {
        const count = currentGroupCount(group.id, adjustments);
        const composition = currentGroupComposition(group.id, adjustments);
        const intakeQueue = bulkIdentificationQueue(group);
        return <article className="group-row" key={group.id}>
          <span className="group-avatar"><Users /></span>
          <div><h3>{group.name}</h3><p>{group.groupType.replaceAll("-", " ")} · {group.location}</p></div>
          <div><small>Count</small><b>{count}</b></div>
          <div><small>Composition</small><b>{composition.map((item) => speciesDefinition(item.speciesId)?.label + " " + item.count).join(", ") || "Empty"}</b></div>
          <div><small>Status / source</small><b>{group.status} · {group.source || "Not recorded"}</b>{group.bulkAcquisition && <small>{group.bulkAcquisition.identificationStage.replaceAll("-", " ")} · {intakeQueue.length} identification follow-up{intakeQueue.length === 1 ? "" : "s"}</small>}</div>
          <button aria-label={`Record change for ${group.name}`} className={controlClass("secondary")} disabled={group.status === "merged" || group.status === "closed"} onClick={() => openGroupAction(group.id)}><ArrowRightLeft />Record change</button>
        </article>;
      })}
    </section>
    <LivestockHousingPanel />
    <LivestockHealthPanel />
    <LivestockBreedingPanel />
    <LivestockProductionPanel />
    <LivestockCarePanel />
    </details>
    {loggingCare && <AccessibleDialog titleId="livestock-log-care-title" onClose={() => setLoggingCare(false)} openerRef={logCareTriggerRef} className="garden-modal calm-sheet livestock-entry-sheet"><header className="livestock-entry-header"><h2 id="livestock-log-care-title">Log care</h2><button type="button" className="modal-close" aria-label="Close log care" onClick={() => setLoggingCare(false)}><X /></button></header>
      <div className="livestock-entry-body"><div className="calm-sheet-fields">
        <label>Who<select aria-label="Who" value={careSubject ? `${careSubject.type}:${careSubject.id}` : ""} onChange={(event) => { const [type, id] = event.target.value.split(":"); setCareSubject(type && id ? { type: type as CareSubject["type"], id } : null); }}><option value="">Choose animal or flock</option>{animals.map((animal) => <option key={animal.id} value={`animal:${animal.id}`}>{animal.name}</option>)}{groups.filter((group) => group.status !== "merged" && group.status !== "closed").map((group) => <option key={group.id} value={`group:${group.id}`}>{group.name}</option>)}</select></label>
        <fieldset><legend>What did you do?</legend><div className="calm-choice">{(["Checked", "Weighed", "Moved", ...(healthAccess ? ["Medicine"] : [])] as CareAction[]).map((action) => <button type="button" key={action} aria-pressed={careAction === action} onClick={() => setCareAction(action)}>{action}</button>)}</div></fieldset>
        {careAction === "Moved" && <label>Where to?<select value={careLocationId} onChange={(event) => setCareLocationId(event.target.value)}><option value="">Record a general move</option>{locations.map((location) => <option value={location.id} key={location.id}>{location.name}</option>)}</select></label>}
        <details><summary>More details</summary><div className="calm-sheet-fields">
          <label>Note<textarea value={careNote} onChange={(event) => setCareNote(event.target.value)} /></label>
          <label>Date<input type="date" value={careDate} onChange={(event) => setCareDate(event.target.value)} /></label>
          <label>Weight<input value={careWeight} onChange={(event) => setCareWeight(event.target.value)} placeholder="e.g. 128 lb" /></label>
          <label>Photo<input type="file" accept="image/*" onChange={(event) => setCarePhoto(event.target.files?.[0]?.name ?? "")} /></label>
          <label>Follow-up reminder<input value={careFollowUpTitle} onChange={(event) => setCareFollowUpTitle(event.target.value)} placeholder="e.g. Check again" /></label>
          <label>Follow-up date<input type="date" value={careFollowUpDate} onChange={(event) => setCareFollowUpDate(event.target.value)} /></label>
        </div></details>
      </div>
      {careError && <p className="form-error" role="alert">{careError}</p>}
      </div>
      <div className="modal-actions livestock-entry-footer"><button type="button" className="calm-secondary" onClick={() => setLoggingCare(false)}>Cancel</button><button type="button" className="calm-primary primary" onClick={saveCare}>Save</button></div>
    </AccessibleDialog>}
    {adding && <AccessibleDialog titleId="livestock-animal-editor-title" onClose={() => setAdding(false)} openerRef={addIndividualTriggerRef} className="garden-modal calm-sheet livestock-entry-sheet"><header className="livestock-entry-header"><h2 id="livestock-animal-editor-title">Add animal</h2><button type="button" className="modal-close" aria-label="Close animal editor" onClick={() => setAdding(false)}><X /></button></header>
      <div className="livestock-entry-body">
      <div className="calm-choice" role="group" aria-label="One animal or a group"><button type="button" aria-pressed={addKind === "individual"} onClick={() => setAddKind("individual")}>One animal</button><button type="button" aria-pressed={addKind === "group"} onClick={() => { setAddKind("group"); setGroupName(name); setGroupSpeciesId(speciesId || species[0]?.id || ""); }}>A group</button></div>
      {addKind === "individual" ? <div className="form-grid"><label className="wide">Name <span className="task-field-required">Required</span><input autoFocus aria-label="Name or working label Required" value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Juniper or Ewe 104" /></label><label>Kind of animal <span className="task-field-required">Required</span><select aria-label="Species Required" value={speciesId} onChange={(event) => { setSpeciesId(event.target.value); setBreedId(""); setBreedKind("unknown"); }} required>{species.map((item) => <option value={item.id} key={item.id}>{item.label}</option>)}</select></label></div> : <div className="form-grid"><label className="wide">Name <span className="task-field-required">Required</span><input autoFocus aria-label="Group name" value={groupName} onChange={(event) => setGroupName(event.target.value)} placeholder="e.g. Layer Flock" /></label><label>Kind of animal <span className="task-field-required">Required</span><select aria-label="Group species" value={groupSpeciesId} onChange={(event) => { setGroupSpeciesId(event.target.value); setGroupBreedId(""); }}>{species.map((item) => <option value={item.id} key={item.id}>{item.label}</option>)}</select></label><label>How many?<input aria-label="Opening count" type="number" min="1" step="1" value={groupCount} onChange={(event) => setGroupCount(event.target.value)} /></label></div>}
      {addKind === "individual" ? <details className="livestock-editor-advanced"><summary>More details</summary><p>Use only details you know. Saving this record never adds a breed, tag, or source to a shared catalog.</p><div className="form-grid">
        <label>Sex / gender<select value={individualSex} onChange={(event) => setIndividualSex(event.target.value)}><option>Unknown</option><option>Female</option><option>Male</option><option>Female intact</option><option>Male intact</option><option>Female spayed</option><option>Male neutered</option><option>Other / species-specific</option></select></label>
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
      {purposes.length > 0 && <fieldset className="livestock-purpose-choices"><legend>Purposes</legend>{purposes.map((item) => <label key={item.id}><input type="checkbox" checked={purposeIds.includes(item.id)} onChange={() => setPurposeIds((current) => current.includes(item.id) ? current.filter((id) => id !== item.id) : [...current, item.id])} /> {item.label}</label>)}</fieldset>}
      <label>Initial notes <span className="task-field-optional">Optional</span><textarea value={intakeNotes} onChange={(event) => setIntakeNotes(event.target.value)} placeholder="Distinguishing marks or intake notes" /></label><label>First care reminder <span className="task-field-optional">Optional</span><input value={routineTitle} onChange={(event) => setRoutineTitle(event.target.value)} placeholder="e.g. Weigh-in" /></label><label>First care date<input type="date" value={routineDate} onChange={(event) => setRoutineDate(event.target.value)} /></label><label>Care repeats<select value={routineRepeat} onChange={(event) => setRoutineRepeat(event.target.value as typeof routineRepeat)}><option value="none">Does not repeat</option><option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option></select></label></details> : <details className="livestock-editor-advanced"><summary>More details</summary><p>Counts, origin, tags, and first care can be added now or later.</p><div className="form-grid">
        <label>Type<select value={groupType} onChange={(event) => setGroupType(event.target.value as LivestockGroupType)}><option value="herd">Herd</option><option value="flock">Flock</option><option value="breeding-group">Breeding group</option><option value="production-group">Production group</option><option value="treatment-cohort">Treatment cohort</option><option value="quarantine-cohort">Quarantine cohort</option></select></label>
        <label>Location<input value={groupLocation} onChange={(event) => setGroupLocation(event.target.value)} /></label>
        <label>Source snapshot<input aria-label="Source snapshot" value={groupSource} onChange={(event) => setGroupSource(event.target.value)} placeholder="Farm, seller, auction, or transfer point" /></label>
        <label>Acquisition date<input type="date" value={groupAcquisitionDate} onChange={(event) => setGroupAcquisitionDate(event.target.value)} /></label>
        <label>Female count<input type="number" min="0" step="1" value={groupFemaleCount} onChange={(event) => setGroupFemaleCount(event.target.value)} /></label>
        <label>Male count<input type="number" min="0" step="1" value={groupMaleCount} onChange={(event) => setGroupMaleCount(event.target.value)} /></label>
      </div></details>}
      {(individualError || groupError) && <p className="form-error" role="alert">{addKind === "group" ? groupError : individualError}</p>}
      </div>
      <div className="modal-actions livestock-entry-footer"><button type="button" className={controlClass("secondary")} onClick={() => setAdding(false)}>Cancel</button>{addKind === "individual" && <button type="button" className={controlClass("secondary")} disabled={!name.trim() || !speciesId} onClick={() => save(true)}>Save and add another</button>}<button type="button" className={controlClass("primary")} disabled={addKind === "group" ? !groupName.trim() || !groupSpeciesId : !name.trim() || !speciesId} onClick={() => { if (addKind === "group") void saveGroup(); else save(); }}>Save</button></div>
    </AccessibleDialog>}    {addingGroup && <AccessibleDialog titleId="livestock-group-editor-title" onClose={() => {if(!groupSaving&&!groupRetry)setAddingGroup(false)}} className="garden-modal calm-sheet livestock-entry-sheet"><header className="livestock-entry-header"><div><span className="eyebrow">Group tracking</span><h2 id="livestock-group-editor-title">Add a herd, flock, or cohort</h2></div><button type="button" className="modal-close" disabled={groupSaving||groupRetry} aria-label="Close group editor" onClick={() => {if(!groupSaving&&!groupRetry)setAddingGroup(false)}}><X /></button></header>
      <div className="livestock-entry-body"><fieldset className="workflow-fieldset" disabled={groupSaving||groupRetry}><div className="form-grid">
        <label className="wide">Group name<input autoFocus value={groupName} onChange={(event) => setGroupName(event.target.value)} /></label>
        <label>Type<select value={groupType} onChange={(event) => setGroupType(event.target.value as LivestockGroupType)}><option value="herd">Herd</option><option value="flock">Flock</option><option value="breeding-group">Breeding group</option><option value="production-group">Production group</option><option value="treatment-cohort">Treatment cohort</option><option value="quarantine-cohort">Quarantine cohort</option></select></label>
        <label>Species<select value={groupSpeciesId} onChange={(event) => { setGroupSpeciesId(event.target.value); setGroupBreedId(""); }}>{species.map((item) => <option value={item.id} key={item.id}>{item.label}</option>)}</select></label>
        <label>Breed composition<select aria-label="Bulk breed composition" value={groupBreedState} onChange={(event) => { setGroupBreedState(event.target.value as typeof groupBreedState); setGroupBreedId(""); }}><option value="unknown">Unknown</option><option value="catalog">One saved breed</option><option value="mixed">Mixed breeds</option><option value="other">Other / unlisted</option></select></label>{groupBreedState === "catalog" && <label>Saved breed<select value={groupBreedId} onChange={(event) => setGroupBreedId(event.target.value)}><option value="">Choose breed</option>{groupBreeds.map((item) => <option value={item.id} key={item.id}>{item.label}</option>)}</select></label>}{groupBreedState === "other" && <label>Local breed description<input aria-label="Bulk local breed description" value={groupOtherBreed} onChange={(event) => setGroupOtherBreed(event.target.value)} /></label>}
        <label>Opening count<input type="number" min="1" step="1" value={groupCount} onChange={(event) => setGroupCount(event.target.value)} /></label>
        <label>Female count<input type="number" min="0" step="1" value={groupFemaleCount} onChange={(event) => setGroupFemaleCount(event.target.value)} /></label>
        <label>Male count<input type="number" min="0" step="1" value={groupMaleCount} onChange={(event) => setGroupMaleCount(event.target.value)} /></label>
        <label>Acquisition date<input type="date" value={groupAcquisitionDate} onChange={(event) => setGroupAcquisitionDate(event.target.value)} /></label><label>Origin<select aria-label="Bulk acquisition origin" value={groupOrigin} onChange={(event) => setGroupOrigin(event.target.value as typeof groupOrigin)}><option value="purchased-farm">Purchased from another farm</option><option value="auction">Auction</option><option value="rescue-transfer">Rescue or transfer</option><option value="other">Other origin</option></select></label><label>Source snapshot (required)<input value={groupSource} onChange={(event) => setGroupSource(event.target.value)} placeholder="Farm, seller, auction, or transfer point" /></label><label>Birth or age summary<input aria-label="Bulk birth or age summary" value={groupBirthSummary} onChange={(event) => setGroupBirthSummary(event.target.value)} placeholder="Estimated 2023-2025, year/season, or unknown" /></label><label>Location<input value={groupLocation} onChange={(event) => setGroupLocation(event.target.value)} /></label>
        <details className="wide workflow-options"><summary>Age range and hatch dates (optional)</summary><div className="form-grid"><label>Youngest age<input type="number" min="0" value={groupAgeMinimum} onChange={(event) => setGroupAgeMinimum(event.target.value)} /></label>
        <label>Oldest age<input type="number" min="0" value={groupAgeMaximum} onChange={(event) => setGroupAgeMaximum(event.target.value)} /></label>
        <label>Age unit<select value={groupAgeUnit} onChange={(event) => setGroupAgeUnit(event.target.value as typeof groupAgeUnit)}><option value="days">Days</option><option value="weeks">Weeks</option><option value="months">Months</option><option value="years">Years</option></select></label>
        {speciesDefinition(groupSpeciesId)?.poultry && <><label>Earliest hatch date<input type="date" value={groupHatchStart} onChange={(event) => setGroupHatchStart(event.target.value)} /></label><label>Latest hatch date<input type="date" value={groupHatchEnd} onChange={(event) => setGroupHatchEnd(event.target.value)} /></label></>}
        </div></details><details className="wide livestock-editor-advanced"><summary>Tag range and staged identification (optional)</summary><p>A range is evidence and a preview, not proof that every animal is individually identified. It will not create individual records automatically.</p><label><input type="checkbox" checked={groupTagRangeEnabled} onChange={(event) => setGroupTagRangeEnabled(event.target.checked)} /> Record a known tag range</label>{groupTagRangeEnabled && <div className="form-grid"><label>Prefix<input aria-label="Bulk tag prefix" value={groupTagPrefix} onChange={(event) => setGroupTagPrefix(event.target.value)} placeholder="e.g. S-" /></label><label>First number<input aria-label="Bulk tag range start" type="number" min="0" value={groupTagStart} onChange={(event) => setGroupTagStart(event.target.value)} /></label><label>Last number<input aria-label="Bulk tag range end" type="number" min="0" value={groupTagEnd} onChange={(event) => setGroupTagEnd(event.target.value)} /></label><label>Padding<input aria-label="Bulk tag padding" type="number" min="0" max="12" value={groupTagPadding} onChange={(event) => setGroupTagPadding(event.target.value)} /></label><label>Color<input aria-label="Bulk tag color" value={groupTagColor} onChange={(event) => setGroupTagColor(event.target.value)} /></label><label>Issuing context<input aria-label="Bulk tag issuing context" value={groupTagContext} onChange={(event) => setGroupTagContext(event.target.value)} placeholder="e.g. farm name" /></label></div>} {groupTagRangeEnabled && <small>{Number.isInteger(Number(groupTagStart)) && Number.isInteger(Number(groupTagEnd)) && Number(groupTagEnd) >= Number(groupTagStart) ? `${Number(groupTagEnd) - Number(groupTagStart) + 1} identifiers will be previewed and checked before save.` : "Enter a valid tag range to preview it."}</small>}</details>
        <label>First care reminder<input value={groupRoutineTitle} onChange={(event) => setGroupRoutineTitle(event.target.value)} placeholder="Optional" /></label>
        <label>Care date<input type="date" value={groupRoutineDate} onChange={(event) => setGroupRoutineDate(event.target.value)} /></label>
      </div>
      {purposes.length > 0 && <fieldset className="livestock-purpose-choices"><legend>Purposes</legend>{purposes.map((item) => <label key={item.id}><input type="checkbox" checked={groupPurposeIds.includes(item.id)} onChange={() => setGroupPurposeIds((current) => current.includes(item.id) ? current.filter((id) => id !== item.id) : [...current, item.id])} /> {item.label}</label>)}</fieldset>}
      </fieldset><section className="workflow-preview" aria-label="Group review"><b>{groupName.trim() || "New group"}: {groupCount || "0"} animals</b><p>{groupFemaleCount || "0"} female · {groupMaleCount || "0"} male · {Math.max(0,Number(groupCount)-Number(groupFemaleCount)-Number(groupMaleCount))} sex unknown.</p><p>Origin: {groupOrigin.replaceAll("-"," ")} · {groupSource.trim() || "Source still needed"} · acquired {groupAcquisitionDate || "date needed"}.</p><p>Saving creates a group count. Individual animal identities are added separately when known.</p></section>{groupError && <p className="form-error" role="alert">{groupError}</p>}
      {groupSaving&&<p role="status">Saving group and opening count…</p>}{groupRetry&&<button data-process-action type="button" disabled={groupSaving} onClick={()=>void retryGroupSave()}>Retry group save</button>}{!groupRetry&&<PendingSaveRecovery/>}
      </div>
      <div className="modal-actions livestock-entry-footer"><button type="button" className={controlClass("secondary")} disabled={groupSaving||groupRetry} onClick={() => {if(!groupSaving&&!groupRetry)setAddingGroup(false)}}>Cancel</button><button className={controlClass("primary")} disabled={groupSaving||groupRetry||!groupName.trim() || !groupSpeciesId} onClick={()=>void saveGroup()}>{groupSaving?"Saving group…":"Save group"}</button></div>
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
      <section className="workflow-preview" aria-label="Group review"><b>{groupName.trim() || "New group"}: {groupCount || "0"} animals</b><p>{groupFemaleCount || "0"} female · {groupMaleCount || "0"} male · {Math.max(0,Number(groupCount)-Number(groupFemaleCount)-Number(groupMaleCount))} sex unknown.</p><p>Origin: {groupOrigin.replaceAll("-"," ")} · {groupSource.trim() || "Source still needed"} · acquired {groupAcquisitionDate || "date needed"}.</p><p>Saving creates a group count. Individual animal identities are added separately when known.</p></section>{groupError && <p className="form-error" role="alert">{groupError}</p>}
      <div className="modal-actions"><button type="button" className={controlClass("secondary")} onClick={() => setActionGroupId(null)}>Cancel</button><button className={controlClass("primary")} disabled={!actionSpeciesId || (groupAction === "promote" ? !promotedName.trim() : !Number(actionQuantity))} onClick={applyGroupAction}>Record adjustment</button></div>
    </AccessibleDialog>}
  </div>;
}
