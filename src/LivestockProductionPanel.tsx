import { dateOnlyFromLocalDate } from "./canonicalValues";
import { useMemo, useState } from "react";
import { Drumstick, Egg, LockKeyhole, PencilLine, TrendingUp, X } from "lucide-react";
import { AccessibleDialog } from "./components/AccessibleDialog";
import { cachedParticipants } from "./participants";
import { loadSessionAccount } from "./userAccounts";
import { loadLivestockGroups } from "./livestockGroups";
import {
  correctProductionEntry,
  deriveEggProductionSummaries,
  deriveMeatCohortSummary,
  effectiveProductionEntries,
  livestockProductionPermission,
  loadProductionCorrections,
  productionPurposeEnabled,
  recordEggProduction,
  recordMeatProduction,
  synchronizeMeatProcessingTargets,
  type LivestockProductionEntry,
} from "./livestockProduction";
import "./livestockProduction.css";
import { listAssets, openAsset } from "./assetStorage";
import { sessionLocationViewer } from "./landModel";

const today = () => dateOnlyFromLocalDate(new Date());

export function LivestockProductionPanel() {
  const account = loadSessionAccount();
  const groups = loadLivestockGroups().filter((group) => group.status !== "merged" && group.status !== "closed");
  const participants = cachedParticipants().filter((item) => item.active);
  const housingAssets = listAssets({ viewer: sessionLocationViewer() }).filter((item) => item.categoryId === "livestock-equipment" || item.categoryId === "buildings");
  const eggEnabled = productionPurposeEnabled("eggs");
  const meatEnabled = productionPurposeEnabled("meat");
  const [entries, setEntries] = useState(effectiveProductionEntries);
  const [correctionCount, setCorrectionCount] = useState(() => loadProductionCorrections().length);
  const [mode, setMode] = useState<"egg" | "meat" | "correct" | null>(null);
  const [selected, setSelected] = useState<LivestockProductionEntry | null>(null);
  const [date, setDate] = useState(today);
  const [groupId, setGroupId] = useState(groups[0]?.id ?? "");
  const [housingId, setHousingId] = useState("");
  const [collectorId, setCollectorId] = useState("");
  const [total, setTotal] = useState("0");
  const [clean, setClean] = useState("0");
  const [dirty, setDirty] = useState("0");
  const [cracked, setCracked] = useState("0");
  const [damaged, setDamaged] = useState("0");
  const [retained, setRetained] = useState("0");
  const [sold, setSold] = useState("0");
  const [householdUsed, setHouseholdUsed] = useState("0");
  const [discarded, setDiscarded] = useState("0");
  const [grade, setGrade] = useState("");
  const [size, setSize] = useState("");
  const [meatEvent, setMeatEvent] = useState<"start" | "weight" | "feed" | "mortality" | "processing" | "outcome">("weight");
  const [sampleCount, setSampleCount] = useState("1");
  const [weightTotal, setWeightTotal] = useState("");
  const [feedQuantity, setFeedQuantity] = useState("");
  const [expenseId, setExpenseId] = useState("");
  const [mortalityQuantity, setMortalityQuantity] = useState("1");
  const [processingDate, setProcessingDate] = useState("");
  const [outcome, setOutcome] = useState("");
  const [inventoryRefs, setInventoryRefs] = useState("");
  const [notes, setNotes] = useState("");
  const [correctionReason, setCorrectionReason] = useState("");
  const [correctedMortality, setCorrectedMortality] = useState("");
  const [error, setError] = useState("");
  const summaries = useMemo(() => deriveEggProductionSummaries(entries, today(), 7), [entries]);
  const meatGroups = groups.filter((group) => group.purposeIds.includes("meat"));
  const eggGroups = groups.filter((group) => group.purposeIds.includes("eggs"));

  function refresh() {
    synchronizeMeatProcessingTargets();
    setEntries(effectiveProductionEntries());
    setCorrectionCount(loadProductionCorrections().length);
  }
  function open(next: "egg" | "meat") {
    const group = next === "egg" ? eggGroups[0] : meatGroups[0]; setMode(next); setGroupId(group?.id ?? "");
    if (next === "egg") setHousingId(group?.housingAssetIds?.[0] ?? housingAssets[0]?.id ?? "");
    setDate(today()); setProcessingDate(""); setNotes(""); setError("");
  }
  function saveEgg() {
    const result = recordEggProduction({
      operationId: crypto.randomUUID(), type: "egg", date, flockGroupId: groupId, housingId,
      collectorParticipantId: collectorId || null, totalCollected: Number(total),
      quantities: { clean: Number(clean), dirty: Number(dirty), cracked: Number(cracked), damaged: Number(damaged), retained: Number(retained), sold: Number(sold), householdUsed: Number(householdUsed), discarded: Number(discarded) },
      grade, size, notes, incubationBatchId: null,
    }, account);
    if (!result.ok) { setError(result.error); return; }
    refresh(); setMode(null);
  }
  function saveMeat() {
    const group = groups.find((item) => item.id === groupId);
    const composition = group?.composition[0];
    const result = recordMeatProduction({
      operationId: crypto.randomUUID(), type: "meat", date, cohortGroupId: groupId, event: meatEvent,
      startCount: meatEvent === "start" ? Number(total) : null,
      weight: meatEvent === "weight" ? { sampleCount: Number(sampleCount), totalWeight: Number(weightTotal), unit: "lb" } : null,
      feed: meatEvent === "feed" ? { quantity: Number(feedQuantity), unit: "lb", expenseId: expenseId || null } : null,
      mortality: meatEvent === "mortality" ? { quantity: Number(mortalityQuantity), speciesId: composition?.speciesId ?? "", breedId: composition?.breedId ?? null, reason: notes } : null,
      targetProcessingDate: processingDate, outcome: meatEvent === "outcome" ? outcome : "",
      inventoryReferenceIds: inventoryRefs.split(",").map((item) => item.trim()).filter(Boolean), notes,
    }, account);
    if (!result.ok) { setError(result.error); return; }
    refresh(); setMode(null);
  }
  function openCorrection(entry: LivestockProductionEntry) {
    setSelected(entry); setNotes(entry.notes); setCorrectionReason("");
    setProcessingDate(entry.type === "meat" ? entry.targetProcessingDate : "");
    setCorrectedMortality(entry.type === "meat" && entry.mortality ? String(entry.mortality.quantity) : "");
    setError(""); setMode("correct");
  }
  function saveCorrection() {
    if (!selected) return;
    const replacement: LivestockProductionEntry = selected.type === "meat" && selected.mortality
      ? { ...selected, notes, mortality: { ...selected.mortality, quantity: Number(correctedMortality) } }
      : selected.type === "meat" ? { ...selected, notes, targetProcessingDate: processingDate } : { ...selected, notes };
    const result = correctProductionEntry({ operationId: crypto.randomUUID(), targetEntryId: selected.id, replacement, reason: correctionReason }, account);
    if (!result.ok) { setError(result.error); return; }
    refresh(); setMode(null);
  }

  if (!livestockProductionPermission(account, "view")) return <section className="production-panel production-locked"><LockKeyhole /><div><h2>Livestock production</h2><p>Production records require Livestock permission.</p></div></section>;
  const meatSummaries = meatGroups.map((group) => ({ group, summary: deriveMeatCohortSummary(group.id, entries) }));
  return <section className="production-panel">
    <div className="production-heading"><div><span><TrendingUp /></span><div><h2>Egg & meat production</h2><p>Entry-backed summaries with no individual-hen requirement.</p></div></div><div>{eggEnabled && <button aria-label="Record egg collection" onClick={() => open("egg")}><Egg />Egg collection</button>}{meatEnabled && <button data-process-action className="primary" aria-label="Record meat cohort event" onClick={() => open("meat")}><Drumstick />Meat cohort event</button>}</div></div>
    <div className="production-summary"><article><small>Eggs · rolling 7 days</small><b>{summaries.rolling.totalCollected}</b><p>{summaries.rolling.layingRate === null ? "No flock count" : (summaries.rolling.layingRate * 100).toFixed(1) + "% laying rate"}</p></article><article><small>Retained / sold / household</small><b>{summaries.rolling.quantities.retained} / {summaries.rolling.quantities.sold} / {summaries.rolling.quantities.householdUsed}</b><p>{summaries.rolling.quantities.discarded} discarded</p></article><article><small>Immutable corrections</small><b>{correctionCount}</b><p>Original entries preserved</p></article></div>
    <div className="production-cohorts">{meatSummaries.map(({ group, summary }) => <article key={group.id}><div><b>{group.name}</b><small>{summary.currentCount} current · {summary.mortality} mortality · {summary.feed} lb feed</small></div><span>{summary.weights.at(-1) ? summary.weights.at(-1)!.average.toFixed(2) + " " + summary.weights.at(-1)!.unit + " avg" : "No weights"}</span></article>)}</div>
    {entries.length > 0 && <div className="production-entries">{entries.slice().sort((a, b) => b.date.localeCompare(a.date)).slice(0, 12).map((entry) => <article key={entry.id}><span>{entry.type === "egg" ? <Egg /> : <Drumstick />}</span><div><b>{entry.type === "egg" ? entry.totalCollected + " eggs" : entry.event.replaceAll("-", " ")}</b><small>{entry.date} · {entry.type === "egg" ? entry.flockGroupId : entry.cohortGroupId}</small></div>{entry.type === "egg" && housingAssets.some((item) => item.id === entry.housingId) && <button onClick={() => openAsset(entry.housingId)}>Open housing</button>}<button onClick={() => openCorrection(entry)}><PencilLine />Correct</button></article>)}</div>}
    {mode && <AccessibleDialog titleId="livestock-production-entry-title" onClose={() => setMode(null)} className="garden-modal production-form"><button type="button" className="modal-close" aria-label="Close production entry editor" onClick={() => setMode(null)}><X /></button><span className="eyebrow">Authoritative production entry</span><h2 id="livestock-production-entry-title">{mode === "egg" ? "Record egg collection" : mode === "meat" ? "Record meat cohort event" : "Append correction"}</h2>
      {mode === "egg" && eggGroups.length === 0 && <p role="status">Add a flock with the Eggs production purpose before recording collection.</p>}{mode === "egg" && housingAssets.length === 0 && <p role="status">Add a housing asset in Property before recording collection.</p>}{mode === "meat" && meatGroups.length === 0 && <p role="status">Add a group with the Meat production purpose before recording an event.</p>}{mode === "egg" && <div className="form-grid"><label>Date<input type="date" value={date} onChange={(event) => setDate(event.target.value)} /></label><label>Flock<select value={groupId} onChange={(event) => { const id = event.target.value; setGroupId(id); setHousingId(groups.find((item) => item.id === id)?.housingAssetIds?.[0] ?? ""); }}>{eggGroups.map((group) => <option value={group.id} key={group.id}>{group.name}</option>)}</select></label><label>Housing asset (required)<select value={housingId} onChange={(event) => setHousingId(event.target.value)}><option value="">Choose housing</option>{housingAssets.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}</select></label><label>Collector (optional)<select value={collectorId} onChange={(event) => setCollectorId(event.target.value)}><option value="">Not attributed</option>{participants.map((item) => <option value={item.id} key={item.id}>{item.displayName}</option>)}</select></label><label>Total collected<input type="number" min="0" value={total} onChange={(event) => setTotal(event.target.value)} /></label><label>Clean<input type="number" min="0" value={clean} onChange={(event) => setClean(event.target.value)} /></label><label>Dirty<input type="number" min="0" value={dirty} onChange={(event) => setDirty(event.target.value)} /></label><label>Cracked<input type="number" min="0" value={cracked} onChange={(event) => setCracked(event.target.value)} /></label><label>Damaged<input type="number" min="0" value={damaged} onChange={(event) => setDamaged(event.target.value)} /></label><label>Retained<input type="number" min="0" value={retained} onChange={(event) => setRetained(event.target.value)} /></label><label>Sold<input type="number" min="0" value={sold} onChange={(event) => setSold(event.target.value)} /></label><label>Household used<input type="number" min="0" value={householdUsed} onChange={(event) => setHouseholdUsed(event.target.value)} /></label><label>Discarded<input type="number" min="0" value={discarded} onChange={(event) => setDiscarded(event.target.value)} /></label><label>Grade (optional)<input value={grade} onChange={(event) => setGrade(event.target.value)} /></label><label>Size (optional)<input value={size} onChange={(event) => setSize(event.target.value)} /></label></div>}
      {mode === "meat" && <div className="form-grid"><label>Date<input type="date" value={date} onChange={(event) => setDate(event.target.value)} /></label><label>Cohort<select value={groupId} onChange={(event) => setGroupId(event.target.value)}>{meatGroups.map((group) => <option value={group.id} key={group.id}>{group.name}</option>)}</select></label><label>Event<select value={meatEvent} onChange={(event) => setMeatEvent(event.target.value as typeof meatEvent)}><option value="start">Cohort start</option><option value="weight">Weight</option><option value="feed">Feed use</option><option value="mortality">Mortality</option><option value="processing">Target processing</option><option value="outcome">Outcome</option></select></label>{meatEvent === "start" && <label>Start count<input type="number" min="1" value={total} onChange={(event) => setTotal(event.target.value)} /></label>}{meatEvent === "weight" && <><label>Sample count<input type="number" min="1" value={sampleCount} onChange={(event) => setSampleCount(event.target.value)} /></label><label>Total sample weight (lb)<input type="number" min="0" step="0.01" value={weightTotal} onChange={(event) => setWeightTotal(event.target.value)} /></label></>}{meatEvent === "feed" && <><label>Feed used (lb)<input type="number" min="0" step="0.01" value={feedQuantity} onChange={(event) => setFeedQuantity(event.target.value)} /></label><label>Expense reference<input value={expenseId} onChange={(event) => setExpenseId(event.target.value)} /></label></>}{meatEvent === "mortality" && <label>Mortality count<input type="number" min="1" value={mortalityQuantity} onChange={(event) => setMortalityQuantity(event.target.value)} /></label>}<label>Target processing<input type="date" value={processingDate} onChange={(event) => setProcessingDate(event.target.value)} /></label>{meatEvent === "outcome" && <label>Outcome<input value={outcome} onChange={(event) => setOutcome(event.target.value)} /></label>}<label>Inventory references<input value={inventoryRefs} onChange={(event) => setInventoryRefs(event.target.value)} placeholder="Comma-separated IDs" /></label></div>}
      {mode === "correct" && <div className="form-grid">{selected?.type === "meat" && !selected.mortality && <label>Corrected target processing<input type="date" value={processingDate} onChange={(event) => setProcessingDate(event.target.value)} /></label>}{selected?.type === "meat" && selected.mortality && <label>Corrected mortality<input type="number" min="0" value={correctedMortality} onChange={(event) => setCorrectedMortality(event.target.value)} /></label>}<label className="wide">Corrected notes<textarea value={notes} onChange={(event) => setNotes(event.target.value)} /></label><label className="wide">Correction reason<input value={correctionReason} onChange={(event) => setCorrectionReason(event.target.value)} /></label></div>}
      {(mode === "egg" || mode === "meat") && <label>Notes<textarea value={notes} onChange={(event) => setNotes(event.target.value)} /></label>}{error && <p className="form-error" role="alert">{error}</p>}<div className="modal-actions"><button type="button" onClick={() => setMode(null)}>Cancel</button><button data-process-action className="primary" disabled={mode === "egg" ? !eggGroups.some(group => group.id === groupId) || !housingAssets.some(asset => asset.id === housingId) : mode === "meat" ? !meatGroups.some(group => group.id === groupId) : false} onClick={mode === "egg" ? saveEgg : mode === "meat" ? saveMeat : saveCorrection}>Save immutable entry</button></div>
    </AccessibleDialog>}
  </section>;
}
