import { fieldInstructions } from "./fieldInstructions";
import { productionDataPlatform } from "./dataPlatformRuntime";
import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, Clock3, Gauge, MapPinned, PackageOpen, Play, ShieldAlert, Square, Tractor, Wrench } from "lucide-react";
import { listAssets, openAsset } from "./assetStorage";
import { listLocations, openLocationOnMap } from "./landModel";
import { maintenanceReadingRequirement } from "./maintenanceStorage";
import type { Participant } from "./participants";
import { adjustTaskCompletionDuration, canParticipantViewTask, completeTaskWork, effectiveCompletionDuration, taskActionPermission, usesServerTaskCompletion, type OperationResult } from "./taskOperations";
import { taskLinkWarnings } from "./taskAssetLocation";
import type { OperationSurface, Task } from "./taskDomain";
import { localApiRequest } from "./localApi";
import type { TaskAssetSnapshot, TaskLocationSnapshot } from "./taskDomain";
import { controlClass } from "./controlSystem";

export function FieldWorkPanel({ task, actor, participants, viewer, manager, surface, onResult }: { task: Task; actor: Participant | null; participants: Participant[]; viewer: Participant | null; manager: boolean; surface: OperationSurface; onResult: (result: OperationResult) => void }) {
  const [notes, setNotes] = useState(""), [duration, setDuration] = useState(""), [meter, setMeter] = useState(""), [message, setMessage] = useState(""), [submitting, setSubmitting] = useState(false), [checked, setChecked] = useState<string[]>([]);
  const timerKey = `hearthland.field-timer:${task.id}`;
  const [timerStartedAt, setTimerStartedAt] = useState(() => Number(sessionStorage.getItem(timerKey)) || null);
  const serverWork = usesServerTaskCompletion(task);
  const [workContext, setWorkContext] = useState<{ taskId: string; actorId: string | null; assetSnapshot: TaskAssetSnapshot | null; locationSnapshot: TaskLocationSnapshot | null; readingRequirement: { kind: "hours" | "mileage" | "usage"; latest: { value: number } | null } | null } | null>(null);
  const [contextError, setContextError] = useState("");
  const [contextRetry, setContextRetry] = useState(0);
  useEffect(() => {
    let active = true;
    setWorkContext(null); setContextError("");
    if (serverWork && actor && (manager || task.assigneeIds.includes(actor.id))) {
      localApiRequest<{ assetSnapshot: TaskAssetSnapshot | null; locationSnapshot: TaskLocationSnapshot | null; readingRequirement: { kind: "hours" | "mileage" | "usage"; latest: { value: number } | null } | null }>(`/api/tasks/${encodeURIComponent(task.id)}/work`)
        .then(value => { if (active) setWorkContext({ ...value, taskId: task.id, actorId: actor.id }); })
        .catch(error => { if (active) setContextError(error instanceof Error ? error.message : "Could not load current work details."); });
    }
    return () => { active = false; };
  }, [task.id, task.updatedAt, actor?.id, manager, serverWork, contextRetry]);
  const currentContext = workContext?.taskId === task.id && workContext.actorId === actor?.id ? workContext : null;
  const localReading = useMemo(() => serverWork ? null : maintenanceReadingRequirement(task), [task.id, task.updatedAt, serverWork]);
  const reading = serverWork ? currentContext?.readingRequirement ?? null : localReading;
  const authorizedIds = task.assigneeIds.includes(viewer?.id ?? "") ? [task.primaryAssetId, ...task.relatedAssetIds].filter((id): id is string => Boolean(id)) : [];
  const assets = productionDataPlatform.isSourceReady("accounting", "hearthland.assets.v1") ? listAssets({ includeArchived: true, viewer, authorizedAssetIds: authorizedIds }) : [];
  const primary = assets.find((item) => item.id === task.primaryAssetId), related = assets.filter((item) => task.relatedAssetIds.includes(item.id));
  const locations = productionDataPlatform.isSourceReady("property", "hearthland.land.features.v1") ? listLocations({ includeArchived: true, viewer, authorizedLocationIds: task.assigneeIds.includes(viewer?.id ?? "") && task.derivedCurrentLocationId ? [task.derivedCurrentLocationId] : [] }) : [];
  const location = locations.find((item) => item.id === task.derivedCurrentLocationId);
  const warnings = serverWork ? [] : taskLinkWarnings(task, viewer);
  const completionPermission = taskActionPermission(task, { actorId: actor?.id, participants, surface }, "complete");
  const canComplete = completionPermission.ok && (!serverWork || Boolean(currentContext));
  const latestCompletion = task.completionHistory.at(-1);
  const workforce = Boolean(viewer && ["dependent", "employee", "volunteer", "contractor"].includes(viewer.type));

  function startTimer() { const started = Date.now(); sessionStorage.setItem(timerKey, String(started)); setTimerStartedAt(started); setMessage("Timer started locally. You can keep working offline."); }
  function stopTimer() { if (!timerStartedAt) return; const minutes = Math.max(1, Math.round((Date.now() - timerStartedAt) / 60000)); setDuration(String(minutes)); sessionStorage.removeItem(timerKey); setTimerStartedAt(null); setMessage(`Timer stopped at ${minutes} minute${minutes === 1 ? "" : "s"}; review before submitting.`); }
  async function complete() {
    if (serverWork && !currentContext) { setMessage("Wait for current work details before completing."); return; }
    if (!completionPermission.ok) { setMessage(completionPermission.message); return; }
    if (reading && meter.trim() === "") { setMessage(`Enter the current ${reading.kind} reading before completing.`); return; }
    const actualDurationMinutes = duration.trim() === "" ? null : Number(duration);
    if (actualDurationMinutes !== null && (!Number.isInteger(actualDurationMinutes) || actualDurationMinutes < 0)) { setMessage("Actual duration must be non-negative whole minutes."); return; }
    setSubmitting(true);
    try {
      const result = await completeTaskWork(task.id, { actorId: actor?.id, participants, surface, notes, actualDurationMinutes, checkedSteps: checked, maintenanceReading: reading ? { kind: reading.kind, value: Number(meter) } : null });
      if (!result.ok) setMessage(result.message); else { sessionStorage.removeItem(timerKey); setMessage(result.task.verificationRequired ? "Submitted for manager verification." : "Work completed."); onResult(result); }
    } catch (error) { setMessage(error instanceof Error ? error.message : "Saving failed. Refresh to check the task before trying again."); }
    finally { setSubmitting(false); }
  }

  function adjustDuration() {
    if (!latestCompletion) return;
    const result = adjustTaskCompletionDuration(task.id, latestCompletion.id, Number(duration), { actorId: actor?.id, participants, surface, reason: notes });
    if (!result.ok) setMessage(result.message); else { setMessage("Duration adjustment appended to the audit history."); onResult(result); }
  }

  if (workforce && viewer && !canParticipantViewTask(task, viewer)) return <section className="field-work-panel" aria-label="Field work unavailable"><p className="field-banner"><ShieldAlert />This work is not assigned or authorized for this participant.</p></section>;
  return <section className="field-work-panel" aria-label="Field work">
    {!navigator.onLine && <p className="field-banner"><AlertTriangle />Internet is unavailable. Saving work still requires your local Homestead OS service.</p>}
    <header><div><small className="field-context-label">Field context</small><span className={`field-priority ${task.priority}`}>{task.priority}</span><h3>{task.title}</h3></div><span className="field-status">{task.status.replaceAll("_", " ")}</span></header>
    <p className="field-instructions">{fieldInstructions(task)}</p>
    {task.source === "garden" && task.description && task.description !== fieldInstructions(task) && <details><summary>Garden source details</summary><p>{task.description}</p></details>}
    <div className="field-facts"><span><b>Due</b>{task.dueDate}{task.dueTime ? ` · ${task.dueTime}` : ""}</span><span><b>Estimated</b>{task.estimatedMinutes === null ? "Not set" : `${task.estimatedMinutes} min`}</span><span><b>Verification</b>{task.verificationRequired ? task.verificationState === "not_required" ? "Required when completed" : task.verificationState === "awaiting" ? "Awaiting review" : task.verificationState === "rejected" ? "Rework requested" : "Approved" : "Not required"}</span></div>
    <div className="field-routing"><article><Tractor /><div><b>Primary asset</b><span>{currentContext?.assetSnapshot?.name ?? primary?.name ?? task.assignmentAssetSnapshot?.name ?? (task.primaryAssetId ? "Unavailable linked asset" : "None")}</span></div>{primary && <button className={controlClass("secondary", "compact")} onClick={() => openAsset(primary.id)}>Open asset</button>}</article>
      {related.map((asset) => <article key={asset.id}><PackageOpen /><div><b>Related asset</b><span>{asset.name}</span></div><button className={controlClass("secondary", "compact")} onClick={() => openAsset(asset.id)}>Open</button></article>)}
      <article><MapPinned /><div><b>Work location</b><span>{currentContext?.locationSnapshot?.name ?? location?.name ?? task.assignmentLocationSnapshot?.name ?? (task.derivedCurrentLocationId ? "Unavailable linked location" : "No resolved location")}</span></div>{location && <button className={controlClass("secondary", "compact")} onClick={() => openLocationOnMap(location.id)}>Open map</button>}</article></div>
    {(task.safetyNotes || task.accessNotes) && <div className="field-cautions">{task.safetyNotes && <p><ShieldAlert /><span><b>Safety</b>{task.safetyNotes}</span></p>}{task.accessNotes && <p><MapPinned /><span><b>Access</b>{task.accessNotes}</span></p>}</div>}
    {(task.requiredEquipment.length > 0 || task.requiredParts.length > 0) && <div className="field-requirements">{task.requiredEquipment.length > 0 && <p><Wrench /><span><b>Tools</b>{task.requiredEquipment.join(", ")}</span></p>}{task.requiredParts.length > 0 && <p><PackageOpen /><span><b>Parts & supplies</b>{task.requiredParts.join(", ")}</span></p>}</div>}
    {task.checklist.length > 0 && <fieldset className="field-checklist"><legend>Work steps</legend>{task.checklist.map((step) => <label key={step}><input type="checkbox" checked={checked.includes(step)} onChange={(event) => setChecked((current) => event.target.checked ? [...current, step] : current.filter((item) => item !== step))} /><span>{step}</span></label>)}</fieldset>}
    {manager && task.managerNotes && <p className="manager-only-note"><ShieldAlert /><span><b>Manager-only note</b>{task.managerNotes}</span></p>}
    {warnings.map((warning) => <p className="task-link-warning" key={warning.code + warning.recordId}>{warning.message} <code>{warning.recordId}</code></p>)}
    {(task.status === "open" || task.status === "needs_rework") && <div className="field-completion"><h3><CheckCircle2 />Complete work</h3>
      {serverWork && completionPermission.ok && !currentContext && <p role="status">{contextError || "Loading current work details…"}{contextError && <button className={controlClass("secondary", "compact")} onClick={() => setContextRetry(value => value + 1)}>Retry work details</button>}</p>}
      {!completionPermission.ok && <p role="status">{completionPermission.message}{completionPermission.code === "actor-unavailable" && <> <a href="#setup/users">Open sign in</a></>}</p>}
      <details><summary>Add completion notes or time (optional)</summary><label>Completion notes<textarea value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="What was done, observed, or left for follow-up?" /></label>
      <div className="field-duration"><label>Actual minutes<input type="number" min="0" step="1" value={duration} onChange={(event) => setDuration(event.target.value)} /></label>{timerStartedAt ? <button className={controlClass("secondary")} onClick={stopTimer}><Square />Stop timer</button> : <button className={controlClass("secondary")} onClick={startTimer}><Play />Start timer</button>}</div>
      </details>
      {reading && <label>Current {reading.kind} reading<input type="number" min="0" step="any" value={meter} onChange={(event) => setMeter(event.target.value)} /><small>{reading.latest ? `Previous: ${reading.latest.value}` : "No prior reading"}</small></label>}
      <button className={controlClass("primary", "touch") + " field-submit"} disabled={!canComplete || submitting} aria-busy={submitting} onClick={complete}>{submitting ? "Saving…" : task.verificationRequired ? "Submit for verification" : "Complete work"}</button></div>}
    {manager && latestCompletion && <div className="duration-adjustment"><Clock3 /><label>Correct actual minutes<input type="number" min="0" step="1" value={duration} onChange={(event) => setDuration(event.target.value)} placeholder={String(effectiveCompletionDuration(task, latestCompletion.id) ?? "")} /></label><label>Audit reason<input value={notes} onChange={(event) => setNotes(event.target.value)} /></label><button className={controlClass("secondary")} onClick={adjustDuration}>Append correction</button></div>}
    {message && <p role="status" className="field-message">{message}</p>}
  </section>;
}
