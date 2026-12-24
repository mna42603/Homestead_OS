import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, CalendarClock, Gauge, Tractor, Wrench } from "lucide-react";
import { openAsset } from "./assetStorage";
import { authorizedMaintenanceOverview } from "./maintenanceExperience";
import { maintenanceReadingRequirement } from "./maintenanceStorage";
import { cachedParticipants } from "./participants";
import { completeTaskWork } from "./taskOperations";
import { loadSessionAccount } from "./userAccounts";
import { productionDataPlatform } from "./dataPlatformRuntime";
import { migrateTask, type Task } from "./taskDomain";
import { useWorkPage, WorkPageControls } from "./useWorkPage";
import { openTask } from "./taskNavigation";

export function MaintenanceOverview() {
  return productionDataPlatform.usesPagedWork ? <CurrentMaintenanceOverview/> : <LegacyMaintenanceOverview/>;
}

function CurrentMaintenanceOverview() {
  const page = useWorkPage<Task>({ owner: "tasks", workView: "current", maintenanceOnly: true, limit: 6 }, () => [], record => migrateTask(record.payload as Task));
  const [message, setMessage] = useState("");
  const [savingId, setSavingId] = useState<string | null>(null);
  const participants = cachedParticipants(), account = loadSessionAccount();
  if (!page.items.length && !page.loading && !page.error) return null;
  async function complete(task: Task) {
    if (savingId) return;
    setSavingId(task.id);
    try {
      const result = await completeTaskWork(task.id, { actorId: account?.id, participants, surface: "overview" });
      setMessage(result.ok ? result.task.verificationRequired ? "Submitted for verification." : "Maintenance completed." : result.message);
      if (result.ok) page.refresh();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not save this maintenance task."); }
    finally { setSavingId(null); }
  }
  return <section className="maintenance-overview"><div className="section-head module-head"><div><h2><Wrench/>Maintenance</h2><p>Assigned maintenance and work awaiting verification</p></div><a href="#tasks">Open Tasks</a></div><div className="maintenance-overview-grid">{page.items.map(task => <article key={task.id}><header><b>{task.title}</b></header><p>Due {task.dueDate} · {task.status.replaceAll("_", " ")}</p><button onClick={() => openTask(task.id)}>Open work</button>{!maintenanceReadingRequirement(task) && task.status !== "awaiting_verification" && <button disabled={savingId === task.id} onClick={() => void complete(task)}>{savingId === task.id ? "Saving…" : "Complete"}</button>}{task.primaryAssetId&&<button onClick={() => openAsset(task.primaryAssetId!)}>Asset</button>}</article>)}</div>{message && <p role="status">{message}</p>}<WorkPageControls page={page} label="maintenance tasks"/></section>;
}

function LegacyMaintenanceOverview() {
  const [revision, setRevision] = useState(0), [message, setMessage] = useState("");
  const participants = cachedParticipants(), account = loadSessionAccount(), actor = participants.find((item) => item.id === account?.id || item.accountId === account?.id) ?? null;
  const referencesReady = productionDataPlatform.isOwnerReady("property") && productionDataPlatform.isOwnerReady("tasks") && productionDataPlatform.isOwnerReady("accounting");
  const records = useMemo(() => referencesReady ? authorizedMaintenanceOverview(actor) : [], [actor?.id, revision, referencesReady]);
  useEffect(() => { const refresh = () => setRevision((value) => value + 1); window.addEventListener("hearthland-maintenance-change", refresh); window.addEventListener("hearthland-task-change", refresh); window.addEventListener("hearthland-data-owner-change", refresh); return () => { window.removeEventListener("hearthland-maintenance-change", refresh); window.removeEventListener("hearthland-task-change", refresh); window.removeEventListener("hearthland-data-owner-change", refresh); }; }, []);
  if (!actor || records.length === 0) return null;
  function openTask(id: string) { sessionStorage.setItem("hearthland.open-task", id); sessionStorage.setItem("hearthland.operation-surface", "overview"); window.location.hash = "tasks"; }
  return <section className="maintenance-overview"><div className="section-head module-head"><div><h2><Wrench />Maintenance</h2><p>Authorized upcoming, overdue, and awaiting-verification work</p></div><a href="#tasks">View maintenance <CalendarClock /></a></div>
    <div className="maintenance-overview-grid">{records.map(({ plan, forecast, task }) => <article className={forecast.state} key={plan.id}><header><b>{plan.title}</b><span>{forecast.state}</span></header><p>{forecast.nextDueDate ? `Due ${forecast.nextDueDate}${plan.dueTime ? ` at ${plan.dueTime}` : ""}` : forecast.nextDueValue !== null ? `Due at ${forecast.nextDueValue} ${plan.intervalUnit}` : plan.intervalType}</p>{forecast.remainingUnits !== null && <small><Gauge />{forecast.remainingUnits} {plan.intervalUnit} remaining</small>}{forecast.estimatedDueDate && <small><AlertTriangle />Estimated {forecast.estimatedDueDate}; not guaranteed</small>}<div>{task && <button onClick={() => openTask(task.id)}>Open work</button>}{task && !maintenanceReadingRequirement(task) && task.status !== "awaiting_verification" && <button onClick={async () => { const result = await completeTaskWork(task.id, { actorId: actor.id, participants, surface: "overview" }); setMessage(result.ok ? result.task.verificationRequired ? "Submitted for verification." : "Maintenance completed." : result.message); }}>Complete</button>}<button onClick={() => openAsset(plan.assetId)}><Tractor />Asset</button></div></article>)}</div>{message && <p role="status">{message}</p>}</section>;
}
