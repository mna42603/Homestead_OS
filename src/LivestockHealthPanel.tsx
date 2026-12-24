import { dateOnlyFromLocalDate } from "./canonicalValues";
import { useMemo, useState } from "react";
import { HeartPulse, LockKeyhole, ShieldCheck, X } from "lucide-react";
import { AccessibleDialog } from "./components/AccessibleDialog";
import { loadAnimalRecords } from "./livestockDomain";
import { currentGroupComposition, loadCountAdjustments, loadLivestockGroups } from "./livestockGroups";
import {
  livestockHealthPermission,
  loadLivestockHealth,
  migrateLegacyLivestockHealth,
  medicationLifecycle,
  recordLivestockHealth,
  withdrawalWindows,
  type HealthTarget,
  type LivestockHealthKind,
  type LivestockHealthRecord,
} from "./livestockHealth";
import { loadSessionAccount } from "./userAccounts";
import { speciesDefinition } from "./livestockCatalog";
import "./livestockHealth.css";

const kinds: Array<[LivestockHealthKind, string]> = [
  ["symptoms", "Symptoms / observation"], ["diagnosis", "Diagnosis"], ["medication", "Medication"],
  ["treatment", "Treatment"], ["vaccination", "Vaccination"], ["parasite-management", "Parasite management"],
  ["injury", "Injury"], ["isolation", "Isolation"], ["quarantine", "Quarantine"],
  ["mortality", "Mortality"], ["necropsy", "Necropsy"], ["veterinary-consultation", "Veterinary consultation"],
];
const date = () => dateOnlyFromLocalDate(new Date());

export function LivestockHealthPanel() {
  const account = loadSessionAccount();
  const permission = livestockHealthPermission(account, "view");
  const animals = loadAnimalRecords();
  const groups = loadLivestockGroups();
  const adjustments = loadCountAdjustments();
  const [records, setRecords] = useState<LivestockHealthRecord[]>(() => {
    try { migrateLegacyLivestockHealth(account); return loadLivestockHealth(account); } catch { return []; }
  });
  const [adding, setAdding] = useState(false);
  const [targetType, setTargetType] = useState<HealthTarget["type"]>("animal");
  const [targetIds, setTargetIds] = useState<string[]>(animals[0] ? [animals[0].id] : []);
  const [housingGroupId, setHousingGroupId] = useState("");
  const [kind, setKind] = useState<LivestockHealthKind>("symptoms");
  const [occurredDate, setOccurredDate] = useState(date);
  const [symptoms, setSymptoms] = useState("");
  const [diagnosis, setDiagnosis] = useState("");
  const [details, setDetails] = useState("");
  const [medicationName, setMedicationName] = useState("");
  const [dosage, setDosage] = useState("");
  const [route, setRoute] = useState("");
  const [frequency, setFrequency] = useState("");
  const [medicationStart, setMedicationStart] = useState(date);
  const [medicationEnd, setMedicationEnd] = useState(date);
  const [lastDoseDate, setLastDoseDate] = useState(date);
  const [meatDays, setMeatDays] = useState("0");
  const [milkDays, setMilkDays] = useState("0");
  const [eggDays, setEggDays] = useState("0");
  const [isolationLocation, setIsolationLocation] = useState("");
  const [veterinarian, setVeterinarian] = useState("");
  const [mortalityQuantity, setMortalityQuantity] = useState("1");
  const [followUpTitle, setFollowUpTitle] = useState("");
  const [followUpDate, setFollowUpDate] = useState("");
  const [error, setError] = useState("");
  const targetGroup = targetType === "group" ? groups.find((group) => group.id === targetIds[0]) : null;
  const targetComposition = targetGroup ? currentGroupComposition(targetGroup.id, adjustments)[0] : null;
  const selectedRecords = useMemo(() => records.slice().sort((left, right) => right.occurredAt.localeCompare(left.occurredAt)), [records]);
  const medicationKind = kind === "medication" || kind === "treatment";
  const symptomsRecord = kind === "symptoms";
  const clinicalReady = symptomsRecord ? Boolean(symptoms.trim() || details.trim()) : Boolean(details.trim());
  const saveBlockedReason = !clinicalReady
    ? symptomsRecord
      ? "Enter symptoms or clinical details to save this record."
      : "Enter clinical details to save this record."
    : "";

  function chooseTargetType(next: HealthTarget["type"]) {
    setTargetType(next);
    setTargetIds(next === "group" ? groups[0] ? [groups[0].id] : [] : next === "housing-group" ? [] : animals[0] ? [animals[0].id] : []);
  }

  function toggleAnimal(id: string) {
    if (targetType === "animal") setTargetIds([id]);
    else setTargetIds((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  }

  function save() {
    setError("");
    if (!account) { setError("Sign in with an authorized manager or veterinary account."); return; }
    const target: HealthTarget = targetType === "housing-group"
      ? { type: "housing-group", ids: [housingGroupId] }
      : targetType === "group"
        ? { type: "group", ids: [targetIds[0] ?? ""] }
        : targetType === "animals"
          ? { type: "animals", ids: targetIds }
          : { type: "animal", ids: [targetIds[0] ?? ""] };
    try {
      const result = recordLivestockHealth({
        operationId: crypto.randomUUID(),
        kind,
        target,
        occurredAt: occurredDate + "T12:00:00.000Z",
        symptoms: symptoms.trim(),
        diagnosis: diagnosis.trim(),
        details: details.trim() || (kind === "symptoms" ? symptoms.trim() : ""),
        medication: medicationKind ? {
          name: medicationName.trim(), dosage: dosage.trim(), route: route.trim(), frequency: frequency.trim(),
          startDate: medicationStart, endDate: medicationEnd, lastDoseDate,
          withdrawalDays: { meat: Number(meatDays), milk: Number(milkDays), eggs: Number(eggDays) },
        } : null,
        followUps: followUpTitle.trim() && followUpDate ? [{
          id: crypto.randomUUID(), title: followUpTitle.trim(), dueDate: followUpDate, time: "",
          reminderMinutes: 60, assigneeIds: [], outputType: "actionable",
        }] : [],
        isolationLocation: isolationLocation.trim(),
        veterinarian: veterinarian.trim(),
        mortality: kind === "mortality" ? {
          quantity: Number(mortalityQuantity),
          speciesId: targetComposition?.speciesId ?? animals.find((animal) => animal.id === targetIds[0])?.speciesId ?? "",
          breedId: targetComposition?.breedId ?? animals.find((animal) => animal.id === targetIds[0])?.breedId ?? null,
          cause: diagnosis.trim() || details.trim(),
        } : null,
      }, account);
      setRecords((current) => [...current, result.record]);
      setAdding(false);
      setSymptoms(""); setDiagnosis(""); setDetails(""); setMedicationName(""); setDosage("");
      setFollowUpTitle(""); setFollowUpDate(""); setError("");
    } catch (value) {
      setError(value instanceof Error ? value.message : String(value));
    }
  }

  if (!permission.allowed) return <section className="health-panel health-locked"><LockKeyhole /><div><h2>Livestock health</h2><p>Sensitive health details require an active manager or veterinarian membership with Livestock permission.</p></div></section>;

  return <section className="health-panel">
    <div className="health-heading"><div><span><HeartPulse /></span><div><h2>Health, treatment & withdrawal</h2><p>One private clinical history for individuals, selected animals, groups, and poultry.</p></div></div><button data-process-action className="primary" onClick={() => setAdding(true)}>Add health record</button></div>
    <div className="health-privacy"><ShieldCheck /><span><b>Sensitive health data</b><small>Visible only to authorized managers and veterinarians. Follow-up tasks contain no diagnosis or medication details.</small></span></div>
    {selectedRecords.length === 0 ? <p className="empty-records">No authorized health records yet.</p> : <div className="health-history">{selectedRecords.map((record) => {
      const lifecycle = medicationLifecycle(record.medication);
      return <article key={record.id}><div><b>{record.kind.replaceAll("-", " ")}</b><small>{record.occurredAt.slice(0, 10)} · {record.target.type} · {record.target.ids.length} target{record.target.ids.length === 1 ? "" : "s"}</small></div><p>{record.diagnosis || record.symptoms || record.details}</p>{record.medication && <div className="withdrawal"><b>{record.medication.name} · {lifecycle}</b>{withdrawalWindows(record.medication).filter((item) => item.days > 0).map((item) => <small key={item.product}>{item.product}: {item.active ? "hold until " + item.clearAt : "cleared " + item.clearAt}</small>)}</div>}</article>;
    })}</div>}
    {adding && <AccessibleDialog titleId="livestock-health-record-title" onClose={() => setAdding(false)} className="garden-modal health-form"><button type="button" className="modal-close" aria-label="Close health record editor" onClick={() => setAdding(false)}><X /></button><span className="eyebrow">Private livestock health</span><h2 id="livestock-health-record-title">Add immutable health record</h2>
      <div className="form-grid">
        <label>Apply to<select value={targetType} onChange={(event) => chooseTargetType(event.target.value as HealthTarget["type"])}><option value="animal">One animal</option><option value="animals">Selected animals</option><option value="group">Herd, flock, or cohort</option><option value="housing-group">Housing group</option></select></label>
        <label>Record type<select value={kind} onChange={(event) => setKind(event.target.value as LivestockHealthKind)}>{kinds.map(([id, label]) => <option value={id} key={id}>{label}</option>)}</select></label>
        {(targetType === "animal" || targetType === "animals") && <fieldset className="wide health-targets"><legend>Animals</legend>{animals.map((animal) => <label key={animal.id}><input type={targetType === "animal" ? "radio" : "checkbox"} checked={targetIds.includes(animal.id)} onChange={() => toggleAnimal(animal.id)} />{animal.name}</label>)}</fieldset>}
        {targetType === "group" && <label className="wide">Group<select value={targetIds[0] ?? ""} onChange={(event) => setTargetIds([event.target.value])}>{groups.filter((group) => group.status !== "merged").map((group) => <option value={group.id} key={group.id}>{group.name}</option>)}</select></label>}
        {targetType === "housing-group" && <label className="wide">Housing group ID<input value={housingGroupId} onChange={(event) => setHousingGroupId(event.target.value)} placeholder="e.g. south-barn-pen-2" /></label>}
        <label>Date<input type="date" value={occurredDate} onChange={(event) => setOccurredDate(event.target.value)} /></label>
        <label>Veterinarian / consultant<input value={veterinarian} onChange={(event) => setVeterinarian(event.target.value)} /></label>
        <label className="wide">Symptoms{symptomsRecord ? " (required if clinical details are empty)" : ""}<textarea value={symptoms} onChange={(event) => setSymptoms(event.target.value)} /></label>
        <label className="wide">Diagnosis<textarea value={diagnosis} onChange={(event) => setDiagnosis(event.target.value)} /></label>
        <label className="wide">Clinical details{symptomsRecord ? " (required if symptoms are empty)" : " (required)"}<textarea value={details} onChange={(event) => setDetails(event.target.value)} required={!symptomsRecord} /></label>
        {(kind === "isolation" || kind === "quarantine") && <label className="wide">Isolation / quarantine location<input value={isolationLocation} onChange={(event) => setIsolationLocation(event.target.value)} /></label>}
        {medicationKind && <><label>Medication<input value={medicationName} onChange={(event) => setMedicationName(event.target.value)} /></label><label>Dosage<input value={dosage} onChange={(event) => setDosage(event.target.value)} /></label><label>Route<input value={route} onChange={(event) => setRoute(event.target.value)} /></label><label>Frequency<input value={frequency} onChange={(event) => setFrequency(event.target.value)} /></label><label>Start<input type="date" value={medicationStart} onChange={(event) => setMedicationStart(event.target.value)} /></label><label>End<input type="date" value={medicationEnd} onChange={(event) => setMedicationEnd(event.target.value)} /></label><label>Last dose<input type="date" value={lastDoseDate} onChange={(event) => setLastDoseDate(event.target.value)} /></label><label>Meat withdrawal days<input type="number" min="0" value={meatDays} onChange={(event) => setMeatDays(event.target.value)} /></label><label>Milk withdrawal days<input type="number" min="0" value={milkDays} onChange={(event) => setMilkDays(event.target.value)} /></label><label>Egg withdrawal days<input type="number" min="0" value={eggDays} onChange={(event) => setEggDays(event.target.value)} /></label></>}
        {kind === "mortality" && <label>Mortality quantity<input type="number" min="1" value={mortalityQuantity} onChange={(event) => setMortalityQuantity(event.target.value)} /></label>}
        <label>Follow-up title<input value={followUpTitle} onChange={(event) => setFollowUpTitle(event.target.value)} /></label><label>Follow-up date<input type="date" value={followUpDate} onChange={(event) => setFollowUpDate(event.target.value)} /></label>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
      {saveBlockedReason && <p className="form-error" role="status">{saveBlockedReason}</p>}
      <div className="modal-actions"><button type="button" onClick={() => setAdding(false)}>Cancel</button><button data-process-action className="primary" disabled={!clinicalReady} onClick={save}>Save private record</button></div>
    </AccessibleDialog>}
  </section>;
}
