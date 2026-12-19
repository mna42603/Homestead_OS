import { dateOnlyFromLocalDate } from "./canonicalValues";
import { useState } from "react";
import { CalendarClock, ClipboardCheck, PencilLine, Plus, Trash2, X } from "lucide-react";
import { AccessibleDialog } from "./components/AccessibleDialog";
import { loadAnimalRecords } from "./livestockDomain";
import { loadLivestockGroups } from "./livestockGroups";
import { cachedParticipants } from "./participants";
import {
  createLivestockCareRoutine,
  deleteLivestockCareRoutine,
  listLivestockCareRoutines,
  livestockCareKinds,
  upcomingLivestockWork,
  updateLivestockCareRoutine,
  type LivestockCareRoutine,
  type LivestockRoutineTarget,
} from "./livestockCareRoutines";
import "./livestockCare.css";

const today = () => dateOnlyFromLocalDate(new Date());

export function LivestockCarePanel() {
  const animals = loadAnimalRecords();
  const groups = loadLivestockGroups().filter((group) => group.status !== "merged" && group.status !== "closed");
  const participants = cachedParticipants().filter((item) => item.active);
  const targets = [
    ...animals.map((item) => ({ type: "animal" as const, id: item.id, label: item.name })),
    ...groups.map((item) => ({ type: "group" as const, id: item.id, label: item.name })),
  ];
  const [selectedTarget, setTarget] = useState<LivestockRoutineTarget>({ type: "animal", id: "" });
  const target = targets.find(item => item.type === selectedTarget.type && item.id === selectedTarget.id) ?? targets[0] ?? { type: "animal" as const, id: "" };
  const routines = target.id ? listLivestockCareRoutines(target) : [];
  const [, setRevision] = useState(0);
  const [editing, setEditing] = useState<LivestockCareRoutine | null | undefined>(undefined);
  const [kind, setKind] = useState<LivestockCareRoutine["kind"]>("inspection");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [dueDate, setDueDate] = useState(today);
  const [time, setTime] = useState("");
  const [recurrence, setRecurrence] = useState<LivestockCareRoutine["recurrence"]>("none");
  const [intervalDays, setIntervalDays] = useState("7");
  const [reminderMinutes, setReminderMinutes] = useState("60");
  const [outputType, setOutputType] = useState<LivestockCareRoutine["outputType"]>("actionable");
  const [assigneeIds, setAssigneeIds] = useState<string[]>([]);
  const [verificationRequired, setVerificationRequired] = useState(false);
  const [error, setError] = useState("");
  const work = target.id ? upcomingLivestockWork(target.id) : { tasks: [], events: [] };

  function choose(value: string) {
    const [type, id] = value.split(":target:");
    const next = { type: type as LivestockRoutineTarget["type"], id };
    setTarget(next); setEditing(undefined);
  }
  function openCreate() {
    setEditing(null); setKind("inspection"); setTitle(""); setDescription(""); setDueDate(today());
    setTime(""); setRecurrence("none"); setOutputType("actionable"); setAssigneeIds([]);
    setVerificationRequired(false); setError("");
  }
  function openEdit(routine: LivestockCareRoutine) {
    setEditing(routine); setKind(routine.kind); setTitle(routine.title); setDescription(routine.description);
    setDueDate(routine.dueDate); setTime(routine.time); setRecurrence(routine.recurrence);
    setIntervalDays(String(routine.intervalDays ?? 7)); setReminderMinutes(String(routine.reminderMinutes ?? 60));
    setOutputType(routine.outputType); setAssigneeIds(routine.assigneeIds);
    setVerificationRequired(routine.verificationRequired); setError("");
  }
  function refresh() { setRevision(value => value + 1); }
  function save() {
    const fields = {
      kind, title, description, dueDate, time, recurrence,
      intervalDays: recurrence === "interval" ? Number(intervalDays) : null,
      recurrenceEndDate: null, recurrenceCount: null,
      reminderMinutes: reminderMinutes === "" ? null : Number(reminderMinutes),
      assigneeIds, outputType, visibility: assigneeIds.length ? "assigned" as const : "household" as const,
      verificationRequired,
    };
    const result = editing
      ? updateLivestockCareRoutine(target, editing.id, fields, "Updated from Livestock care workspace.")
      : createLivestockCareRoutine(target, { id: crypto.randomUUID(), ...fields });
    if (!result.ok) { setError(result.error); return; }
    refresh(); setEditing(undefined);
  }
  function toggle(routine: LivestockCareRoutine) {
    updateLivestockCareRoutine(target, routine.id, { enabled: !routine.enabled }, routine.enabled ? "Disabled from Livestock care workspace." : "Re-enabled from Livestock care workspace.");
    refresh();
  }
  function remove(routine: LivestockCareRoutine) {
    deleteLivestockCareRoutine(target, routine.id, "Deleted from Livestock care workspace.");
    refresh();
  }

  return <section className="care-panel">
    <div className="care-heading"><div><span><ClipboardCheck /></span><div><h2>Care routines & linked work</h2><p>Explicit saved care synchronized with Tasks and Calendar.</p></div></div><div><select value={target.type + ":target:" + target.id} onChange={(event) => choose(event.target.value)}>{targets.map((item) => <option value={item.type + ":target:" + item.id} key={item.type + item.id}>{item.label} · {item.type}</option>)}</select><button data-process-action className="primary" disabled={!target.id} onClick={openCreate}><Plus />Add routine</button></div></div>
    <div className="care-work"><CalendarClock /><b>{work.tasks.length}</b><small>upcoming tasks</small><b>{work.events.length}</b><small>upcoming calendar items</small></div>
    {routines.filter((item) => !item.deleted).length === 0 ? <p className="empty-records">No routines are created automatically. Add only the care this target needs.</p> : <div className="care-routines">{routines.filter((item) => !item.deleted).map((routine) => <article className={routine.enabled ? "" : "disabled"} key={routine.id}><div><b>{routine.title}</b><small>{routine.kind.replaceAll("-", " ")} · {routine.dueDate} · {routine.recurrence} · {routine.outputType}</small></div><span>{routine.enabled ? "Enabled" : "Disabled"}</span><button aria-label={`Edit ${routine.title}`} onClick={() => openEdit(routine)}><PencilLine />Edit</button><button aria-label={`${routine.enabled ? "Disable" : "Enable"} ${routine.title}`} onClick={() => toggle(routine)}>{routine.enabled ? "Disable" : "Enable"}</button><button data-process-action className="danger" aria-label={`Delete ${routine.title}`} onClick={() => remove(routine)}><Trash2 />Delete</button></article>)}</div>}
    {editing !== undefined && <AccessibleDialog titleId="livestock-care-routine-title" onClose={() => setEditing(undefined)} className="garden-modal care-form"><button type="button" className="modal-close" aria-label="Close care routine editor" onClick={() => setEditing(undefined)}><X /></button><span className="eyebrow">Livestock care source</span><h2 id="livestock-care-routine-title">{editing ? "Update care routine" : "Add care routine"}</h2><div className="form-grid"><label>Care type<select value={kind} onChange={(event) => setKind(event.target.value as typeof kind)}>{livestockCareKinds.map((item) => <option value={item.id} key={item.id}>{item.label}</option>)}</select></label><label>Output<select value={outputType} onChange={(event) => setOutputType(event.target.value as typeof outputType)}><option value="actionable">Actionable Task</option><option value="informational">Informational Calendar item</option></select></label><label className="wide">Title<input value={title} onChange={(event) => setTitle(event.target.value)} /></label><label className="wide">Description<textarea value={description} onChange={(event) => setDescription(event.target.value)} /></label><label>Due date<input type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} /></label><label>Time<input type="time" value={time} onChange={(event) => setTime(event.target.value)} /></label><label>Repeats<select value={recurrence} onChange={(event) => setRecurrence(event.target.value as typeof recurrence)}><option value="none">Does not repeat</option><option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option><option value="interval">Custom interval</option></select></label>{recurrence === "interval" && <label>Interval days<input type="number" min="1" value={intervalDays} onChange={(event) => setIntervalDays(event.target.value)} /></label>}<label>Reminder minutes<input type="number" min="0" value={reminderMinutes} onChange={(event) => setReminderMinutes(event.target.value)} /></label><fieldset className="wide care-assignees"><legend>Assignees</legend>{participants.map((item) => <label key={item.id}><input type="checkbox" checked={assigneeIds.includes(item.id)} onChange={() => setAssigneeIds((current) => current.includes(item.id) ? current.filter((id) => id !== item.id) : [...current, item.id])} />{item.displayName}</label>)}</fieldset><label className="wide"><input type="checkbox" checked={verificationRequired} onChange={(event) => setVerificationRequired(event.target.checked)} /> Completion requires verification</label></div>{error && <p className="form-error" role="alert">{error}</p>}<div className="modal-actions"><button type="button" onClick={() => setEditing(undefined)}>Cancel</button><button data-process-action className="primary" onClick={save}>Save routine</button></div></AccessibleDialog>}
  </section>;
}
