import { MaintenancePlanPreview } from "./MaintenancePlanPreview";
import "./processRefinement.css";
import { dateOnlyFromLocalDate } from "./canonicalValues";
import { useEffect, useMemo, useRef, useState } from "react";
import { CalendarClock, Gauge, Plus, Wrench } from "lucide-react";
import type { FarmAsset } from "./assetStorage";
import {
  createMaintenancePlan, disableMaintenancePlan, listMaintenanceCorrections, listMaintenanceHistory,
  listMaintenancePlans, listMeterReadings, recordMeterReading,
  synchronizeMaintenancePlan, updateMaintenancePlan, type MaintenanceIntervalType, type MaintenancePlan,
} from "./maintenanceStorage";
import { cachedParticipants } from "./participants";
import { productionDataPlatform } from "./dataPlatformRuntime";
import { listTasks } from "./taskRepository";
import { deriveAssetCostSummary } from "./financialAssetLinks";
import { maintenanceForecast, maintenanceReminderAt, repairMaintenanceLinks } from "./maintenanceExperience";

const unit = (type: MaintenanceIntervalType): MaintenancePlan["intervalUnit"] =>
  type === "hours" ? "hours" : type === "mileage" ? "miles" : type === "usage" ? "uses"
    : type === "seasonal" ? "season" : type === "calendar" || type === "inspection" ? "days" : "none";

export function MaintenancePanel({ asset, canManage }: { asset: FarmAsset; canManage: boolean }) {
  const [saving, setSaving] = useState(false);
  const [retrySave, setRetrySave] = useState(false);
  const saveLock = useRef(false);
  const savedAction = useRef<(() => void) | null>(null);
  async function persist(change: () => void, success: () => void) {
    if (!canManage || saveLock.current || retrySave) return;
    saveLock.current = true; setSaving(true); setMessage("Saving maintenance...");
    try {
      await productionDataPlatform.runAtomic(change);
      success();
    } catch (reason) {
      const pending = productionDataPlatform.hasPendingWrites;
      savedAction.current = pending ? success : null;
      setRetrySave(pending);
      setMessage(reason instanceof Error ? reason.message : "Maintenance could not be saved.");
    } finally { saveLock.current = false; setSaving(false); }
  }
  async function retry() {
    if (saveLock.current) return;
    saveLock.current = true; setSaving(true);
    try {
      await productionDataPlatform.retryWrites();
      savedAction.current?.(); savedAction.current = null; setRetrySave(false);
    } catch (reason) { setMessage(reason instanceof Error ? reason.message : "Save still pending. Retry when connected."); }
    finally { saveLock.current = false; setSaving(false); }
  }
  const [revision, setRevision] = useState(0);
  const [editingId, setEditingId] = useState<string | null>(null);
  const participants = cachedParticipants();
  const [message, setMessage] = useState("");
  const [meter, setMeter] = useState("");
  const [meterCorrection, setMeterCorrection] = useState(false);
  const [correctionReason, setCorrectionReason] = useState("");
  const plans = useMemo(() => listMaintenancePlans(asset.id), [asset.id, revision]);
  const history = useMemo(() => listMaintenanceHistory(asset.id), [asset.id, revision]);
  const readings = useMemo(() => listMeterReadings(asset.id), [asset.id, revision]);
  const corrections = useMemo(() => listMaintenanceCorrections(), [revision]);
  const costs = useMemo(() => canManage ? deriveAssetCostSummary(asset.id) : null, [asset.id, canManage, revision]);
  const editing = editingId === "new" ? null : plans.find((plan) => plan.id === editingId) ?? null;

  useEffect(() => {
    const refresh = () => setRevision((value) => value + 1);
    window.addEventListener("hearthland-maintenance-change", refresh);
    window.addEventListener("hearthland-task-change", refresh);
    return () => {
      window.removeEventListener("hearthland-maintenance-change", refresh);
      window.removeEventListener("hearthland-task-change", refresh);
    };
  }, []);

  function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const intervalType = String(data.get("intervalType")) as MaintenanceIntervalType;
    const intervalValue = Number(data.get("intervalValue")) || null;
    const nextDueDate = String(data.get("nextDueDate")) || null;
    const common = {
      assigneeIds: data.getAll("assigneeIds").map(String),
      title: String(data.get("title")), instructions: String(data.get("instructions")), intervalType,
      intervalValue, intervalUnit: unit(intervalType), recurrenceAnchor: nextDueDate ?? dateOnlyFromLocalDate(new Date()),
      nextDueValue: ["hours", "mileage", "usage"].includes(intervalType) ? (editing?.nextDueValue ?? intervalValue) : null,
      nextDueDate, dueTime: String(data.get("dueTime")), warningThreshold: Number(data.get("warningThreshold")) || 7,
      reminderMinutes: String(data.get("reminderMinutes")) === "" ? null : Number(data.get("reminderMinutes")),
      outputType: String(data.get("outputType")) as MaintenancePlan["outputType"],
      estimatedMinutes: Number(data.get("duration")) || null,
      requiredTools: String(data.get("tools")).split(",").map((item) => item.trim()).filter(Boolean),
      requiredParts: String(data.get("parts")).split(",").map((item) => item.trim()).filter(Boolean),
      checklist: String(data.get("checklist")).split("\n").map((item) => item.trim()).filter(Boolean),
      verificationRequired: data.get("verificationRequired") === "on",
    };
    void persist(() => {
      const result = editing
        ? updateMaintenancePlan(editing.id, common)
        : createMaintenancePlan({ assetId: asset.id, categoryId: "maintenance", priority: "normal",
          visibility: "household", enabled: true, ...common });
      if (!result.ok) throw new Error(result.message);
    }, () => { setMessage(`Maintenance plan ${editing ? "updated" : "created"} and synchronized.`); setEditingId(null); });
  }

  function reading(kind: "hours" | "mileage" | "usage") {
    const prior = [...readings].reverse().find((item) => item.kind === kind);
    if (meterCorrection && !prior) { setMessage("There is no prior matching reading to correct."); return; }
    const correction = meterCorrection && prior ? { ofId: prior.id, reason: correctionReason } : null;
    void persist(() => { const result = recordMeterReading(asset.id, kind, Number(meter), correction); if (!result.ok) throw new Error(result.message); },
      () => { setMessage("Meter reading recorded."); setMeter(""); setMeterCorrection(false); setCorrectionReason(""); });
  }

  return <section className="maintenance-panel">
    <fieldset disabled={saving || retrySave} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
    <header>
      <div><h4><Wrench />Maintenance</h4><p>Plans use the shared Task, Calendar, and completion lifecycle.</p></div>
      <div>{canManage && <button onClick={() => { void persist(() => { const result = repairMaintenanceLinks(); if (result.conflicts.length) throw new Error(result.conflicts.map(item => item.message).join(" ")); }, () => setMessage("Maintenance links checked and saved.")); }}>Repair links</button>}{canManage && <button onClick={() => setEditingId((value) => value ? null : "new")}><Plus />Plan</button>}</div>
    </header>
    {editingId && <form key={editingId} onSubmit={save}>
      <label>Title<input name="title" required defaultValue={editing?.title} /></label>
      <div><label>Interval<select name="intervalType" defaultValue={editing?.intervalType ?? "calendar"}>
        <option value="calendar">Calendar days</option><option value="hours">Engine hours</option>
        <option value="mileage">Mileage</option><option value="usage">Usage count</option>
        <option value="seasonal">Seasonal date</option><option value="inspection">Inspection-only</option>
        <option value="condition">Condition-triggered</option><option value="manual">Manual</option>
      </select></label><label>Repeat every<input name="intervalValue" type="number" min="1" defaultValue={editing?.intervalValue ?? ""} /></label></div>
      <div><label>Next due date<input name="nextDueDate" type="date" defaultValue={editing?.nextDueDate ?? ""} /></label>
        <label>Due time<input name="dueTime" type="time" defaultValue={editing?.dueTime ?? ""} /></label></div>
      <details className="maintenance-form-options"><summary>Reminders and calendar display (optional)</summary>
      <div><label>Warning window<input name="warningThreshold" type="number" min="0" defaultValue={editing?.warningThreshold ?? 7} /></label>
        <label>Reminder<select name="reminderMinutes" defaultValue={editing?.reminderMinutes ?? 1440}><option value="">None</option><option value="0">At due time</option><option value="15">15 minutes before</option><option value="60">1 hour before</option><option value="1440">1 day before</option><option value="2880">2 days before</option><option value="10080">1 week before</option></select></label></div>
      <label>Calendar output<select name="outputType" defaultValue={editing?.outputType ?? "actionable"}><option value="actionable">Actionable Task in Calendar</option><option value="informational">Informational Calendar event</option><option value="both">Task and informational event</option></select></label>
      </details>
      <fieldset><legend>Assign recurring work</legend>
        <p>Applies to future work and current unfinished work. An assignment changed on an individual Task stays in place. Completed work keeps its history.</p>
        {participants.filter(person => person.active || editing?.assigneeIds.includes(person.id)).map(person => <label key={person.id}><input type="checkbox" name="assigneeIds" value={person.id} defaultChecked={editing?.assigneeIds.includes(person.id)} />{person.displayName}{!person.active ? " (inactive)" : ""}</label>)}
        {!participants.length && <p>No participants available. Add users in Settings to assign recurring work.</p>}
      </fieldset>
      <details className="maintenance-form-options"><summary>Instructions, supplies, and checklist (optional)</summary>
      <label>Instructions<textarea name="instructions" defaultValue={editing?.instructions} /></label>
      <label>Estimated minutes<input name="duration" type="number" min="0" defaultValue={editing?.estimatedMinutes ?? ""} /></label>
      <label>Required tools<input name="tools" defaultValue={editing?.requiredTools.join(", ")} /></label>
      <label>Required parts or supplies<input name="parts" defaultValue={editing?.requiredParts.join(", ")} /></label>
      <label>Checklist<textarea name="checklist" defaultValue={editing?.checklist.join("\n")} /></label>
      </details>
      <label className="check"><input name="verificationRequired" type="checkbox" defaultChecked={editing?.verificationRequired} />Require verification before advancing</label>
      <MaintenancePlanPreview/><div className="planner-actions"><button data-process-action className="primary">Save plan</button><button type="button" onClick={() => setEditingId(null)}>Cancel</button></div>
    </form>}
    {plans.length ? <div className="maintenance-plans">{plans.map((plan) => {
      const task = listTasks({}).find((item) => item.sourceRoutineId === plan.id && !item.archived && !item.done);
      const forecast = maintenanceForecast(plan), state = task?.status === "awaiting_verification" ? "awaiting-verification" : forecast.state;
      return <article key={plan.id} className={state}><div><b>{plan.title}</b>
        <small>{state} · {plan.nextDueDate ? `due ${plan.nextDueDate}${plan.dueTime ? ` at ${plan.dueTime}` : ""}` : plan.nextDueValue !== null ? `due at ${plan.nextDueValue} ${plan.intervalUnit}${forecast.remainingUnits !== null ? ` · ${forecast.remainingUnits} remaining` : ""}` : plan.intervalType}</small>
        {forecast.estimatedDueDate && <small>Estimated date {forecast.estimatedDueDate} · {forecast.estimateLabel}</small>}<small>{plan.outputType} · {maintenanceReminderAt(plan) ? `reminder ${maintenanceReminderAt(plan)}` : "no active date reminder"} · source {plan.source.owner}</small>
      </div>{task && <button onClick={() => { sessionStorage.setItem("hearthland.open-task", task.id); window.location.hash = "tasks"; }}><CalendarClock />Open task</button>}
      {canManage && <button onClick={() => setEditingId(plan.id)}>Edit</button>}
      {canManage && <button onClick={() => { void persist(() => { const result = plan.enabled ? disableMaintenancePlan(plan.id) : updateMaintenancePlan(plan.id, { enabled: true }); if (!result.ok) throw new Error(result.message); }, () => setMessage(plan.enabled ? "Plan disabled; future generated work archived." : "Plan enabled and synchronized.")); }}>{plan.enabled ? "Disable" : "Enable"}</button>}
      {canManage && <button onClick={() => { void persist(() => { const result = synchronizeMaintenancePlan(plan); if (!result.ok) throw new Error(result.message); }, () => setMessage("Plan synchronization checked.")); }}>Sync</button>}</article>;
    })}</div> : <p>No maintenance plans yet.</p>}
    {canManage && <div className="meter-entry"><Gauge />
      <label>Current reading<input type="number" min="0" value={meter} onChange={(event) => setMeter(event.target.value)} /></label>
      <button onClick={() => reading("hours")}>Hours</button><button onClick={() => reading("mileage")}>Miles</button><button onClick={() => reading("usage")}>Uses</button>
      <label className="check"><input type="checkbox" checked={meterCorrection} onChange={(event) => setMeterCorrection(event.target.checked)} />Correction</label>
      {meterCorrection && <label>Reason<input value={correctionReason} required onChange={(event) => setCorrectionReason(event.target.value)} /></label>}
      <small>{readings.at(-1) ? `Last: ${readings.at(-1)!.value}` : "No readings"}</small>
    </div>}
    <div className="maintenance-history"><h4>Maintenance history</h4>{history.length ? [...history].reverse().map((item) => {
      const correction = corrections.find((entry) => entry.historyId === item.id);
      const linkedCosts = costs?.entries.filter((entry) => entry.maintenanceHistoryId === item.id) ?? [];
      const linkedTotal = linkedCosts.reduce((sum, entry) => sum + entry.amountCents, 0);
      return <article key={item.id}><b>{plans.find((plan) => plan.id === item.planId)?.title ?? "Historical maintenance"}</b>
        <small>{item.completedAt.slice(0, 10)} · {item.completedById}{item.actualReading !== null ? ` · reading ${item.actualReading}` : ""}{item.actualDurationMinutes !== null ? ` · ${item.actualDurationMinutes} min` : ""}</small>
        <span>{item.notes || "Completed through Tasks"}{linkedCosts.length ? ` · $${(linkedTotal / 100).toFixed(2)} linked costs (${linkedCosts.filter((entry) => entry.category === "parts").length} parts allocation${linkedCosts.filter((entry) => entry.category === "parts").length === 1 ? "" : "s"})` : ""}</span>{correction && <em>Corrected: reopened · {correction.reason || "No reason recorded"}</em>}
        <button onClick={() => { sessionStorage.setItem("hearthland.open-task", item.taskId); window.location.hash = "tasks"; }}>Open Task</button>
      </article>;
    }) : <p>No completed maintenance yet.</p>}</div>
    </fieldset>
    {retrySave && <button disabled={saving} onClick={() => void retry()}>Retry maintenance save</button>}
    {message && <p role="status">{message}</p>}
  </section>;
}
