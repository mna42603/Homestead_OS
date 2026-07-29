import { useEffect, useState } from "react";
import { Activity, CalendarClock, FileDown, ShieldCheck, Trash2, Wrench } from "lucide-react";
import {
  applyBackupRepair, applyRetention, createSupportBundle, evaluateBackupPolicies,
  getBackupHealth, listBackupPolicies, previewBackupRepair, previewRetention,
  saveBackupPolicy, type BackupDestination, type BackupHealth, type BackupPolicy,
  type PolicyEvaluation, type RepairPlan, type RetentionPlan, type SupportBundle,
} from "./backupClient";
import { controlClass } from "./controlSystem";
import "./backupOperations.css";

const size = (bytes: number) => (bytes / 1024 / 1024).toFixed(1) + " MiB";

export function BackupOperationsPanel({ destinations }: { destinations: BackupDestination[] }) {
  const [policies, setPolicies] = useState<BackupPolicy[]>([]);
  const [evaluations, setEvaluations] = useState<PolicyEvaluation[]>([]);
  const [health, setHealth] = useState<BackupHealth | null>(null);
  const [label, setLabel] = useState("Daily backup");
  const [destinationId, setDestinationId] = useState("");
  const [cadence, setCadence] = useState<BackupPolicy["cadence"]>("daily");
  const [localTime, setLocalTime] = useState("02:00");
  const [weekday, setWeekday] = useState(1);
  const [keepLast, setKeepLast] = useState(5);
  const [tieredRetention, setTieredRetention] = useState(true);
  const [retention, setRetention] = useState<RetentionPlan | null>(null);
  const [repair, setRepair] = useState<RepairPlan | null>(null);
  const [supportPreview, setSupportPreview] = useState<SupportBundle | null>(null);
  const [supportCaseId, setSupportCaseId] = useState("");
  const [reproductionSteps, setReproductionSteps] = useState("");
  const [supportCategories, setSupportCategories] = useState(["system-health", "data-integrity", "backup-recovery"]);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [working, setWorking] = useState(false);

  async function refresh() {
    try {
      const [nextPolicies, nextHealth] = await Promise.all([listBackupPolicies(), getBackupHealth()]);
      setPolicies(nextPolicies); setHealth(nextHealth);
      setDestinationId(current => current || destinations[0]?.id || "");
    } catch (value) { setError(value instanceof Error ? value.message : String(value)); }
  }
  useEffect(() => { void refresh(); }, [destinations]);

  async function save(event: React.FormEvent) {
    event.preventDefault(); setWorking(true); setError("");
    try {
      await saveBackupPolicy({
        label, destinationId, cadence, localTime, weekday: cadence === "weekly" ? weekday : null,
        timezoneOffsetMinutes: -new Date().getTimezoneOffset(), keepLast, tieredRetention, enabled: true,
      });
      setMessage("Backup policy saved. Passphrases remain request-only.");
      await refresh();
    } catch (value) { setError(value instanceof Error ? value.message : String(value)); }
    finally { setWorking(false); }
  }
  async function evaluate() {
    setWorking(true); setError("");
    try { setEvaluations(await evaluateBackupPolicies()); setMessage("Schedules evaluated against the latest verified backups."); await refresh(); }
    catch (value) { setError(value instanceof Error ? value.message : String(value)); }
    finally { setWorking(false); }
  }
  async function planRetention(policyId: string) {
    setWorking(true); setError("");
    try { setRetention(await previewRetention(policyId)); }
    catch (value) { setError(value instanceof Error ? value.message : String(value)); }
    finally { setWorking(false); }
  }
  async function prune() {
    if (!retention) return; setWorking(true); setError("");
    try { await applyRetention(retention); setMessage("Retention applied from the reviewed plan. Safety backups were excluded."); setRetention(null); await refresh(); }
    catch (value) { setError(value instanceof Error ? value.message : String(value)); }
    finally { setWorking(false); }
  }
  async function planRepair() {
    setWorking(true); setError("");
    try { setRepair(await previewBackupRepair()); }
    catch (value) { setError(value instanceof Error ? value.message : String(value)); }
    finally { setWorking(false); }
  }
  async function executeRepair() {
    if (!repair) return; setWorking(true); setError("");
    try { await applyBackupRepair(repair); setRepair(null); setMessage("Repair completed. Authoritative records and history were preserved."); await refresh(); }
    catch (value) { setError(value instanceof Error ? value.message : String(value)); }
    finally { setWorking(false); }
  }
  async function previewSupport() {
    setWorking(true); setError("");
    try {
      const bundle = await createSupportBundle({ categories: supportCategories, supportCaseId, reproductionSteps });
      setSupportPreview(bundle); setMessage("Review the redacted preview before downloading it.");
    } catch (value) { setError(value instanceof Error ? value.message : String(value)); }
    finally { setWorking(false); }
  }
  function downloadSupport() {
    if (!supportPreview) return;
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([JSON.stringify(supportPreview, null, 2)], { type: "application/json" }));
    link.download = "homestead-support-bundle.json"; link.click(); URL.revokeObjectURL(link.href);
    setMessage("Redacted support bundle downloaded. It is not sent anywhere by Homestead OS.");
  }
  function toggleSupportCategory(category: string) {
    setSupportCategories(current => current.includes(category) ? current.filter(item => item !== category) : [...current, category]);
  }

  return <section className="backup-panel operations-panel">
    <div className="backup-heading"><CalendarClock/><div><h2>Schedules, retention & health</h2><p>Deterministic policies and privacy-safe maintenance for local storage.</p></div></div>
    {message && <p className="backup-message" role="status">{message}</p>}{error && <p className="form-error" role="alert">{error}</p>}
    <div className="operations-grid">
      <form onSubmit={save}>
        <h3>Backup policy</h3>
        <label>Name<input value={label} onChange={event => setLabel(event.target.value)} required /></label>
        <label>Destination<select value={destinationId} onChange={event => setDestinationId(event.target.value)} required><option value="">Choose</option>{destinations.map(item => <option value={item.id} key={item.id}>{item.label}</option>)}</select></label>
        <label>Cadence<select value={cadence} onChange={event => setCadence(event.target.value as BackupPolicy["cadence"])}><option value="manual">Manual</option><option value="daily">Daily</option><option value="weekly">Weekly</option><option value="on-exit">On exit</option></select></label>
        <label>Local time<input type="time" value={localTime} onChange={event => setLocalTime(event.target.value)} /></label>
        {cadence === "weekly" && <label>Weekday<select value={weekday} onChange={event => setWeekday(Number(event.target.value))}>{["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"].map((day, index) => <option value={index + 1} key={day}>{day}</option>)}</select></label>}
        <label>Keep latest<input type="number" min={1} max={100} value={keepLast} onChange={event => setKeepLast(Number(event.target.value))} /></label>
        <label><input type="checkbox" checked={tieredRetention} onChange={event => setTieredRetention(event.target.checked)} /> Keep weekly/monthly tiers</label>
        <button className={controlClass("primary")} disabled={working || !destinationId}><CalendarClock/>Save policy</button>
      </form>
      <div className="health-summary">
        <h3><Activity/>Storage health</h3>
        {health ? <><strong className={health.status}>{health.status}</strong><p>Database: {health.databaseIntegrity} · links: {health.foreignKeyViolations}</p><p>Missing attachments: {health.missingAttachments} · orphan files: {health.orphanAttachmentFiles} · incomplete writes: {health.incompleteWrites}</p><p>Data directory: {size(health.storage.totalBytes ?? 0)} · backups: {size(health.storage.backupsBytes ?? 0)}</p></> : <p>Health not loaded.</p>}
        <button className={controlClass("secondary")} disabled={working} onClick={() => void evaluate()}><CalendarClock/>Evaluate schedules</button>
        <button className={controlClass("secondary")} disabled={working} onClick={() => void planRepair()}><Wrench/>Preview safe repair</button>
        <button className={controlClass("secondary")} disabled={working} onClick={() => void previewSupport()}><FileDown/>Preview support bundle</button>
      </div>
    </div>
    <div className="policy-list">{policies.map(policy => { const evaluation = evaluations.find(item => item.policyId === policy.id); return <article key={policy.id}><div><b>{policy.label} · {policy.cadence}</b><small>{evaluation?.missed ? "Missed backup" : evaluation?.due ? "Backup due" : "Current"} · keep {policy.keepLast}{policy.tieredRetention ? " + tiers" : ""}</small><small>{evaluation?.executionCapability ?? "Evaluate to check host execution capability"}</small></div><button className={controlClass("secondary")} disabled={working} onClick={() => void planRetention(policy.id)}><Trash2/>Preview retention</button></article>; })}</div>
    {retention && <div className="maintenance-preview"><h3>Retention preview</h3><p>Keep {retention.keep.length}; prune {retention.prune.length}; reclaim about {size(retention.reclaimBytes)}.</p><button className={controlClass("destructive")} disabled={working || !retention.prune.length} onClick={() => void prune()}><Trash2/>Apply reviewed pruning</button><button className={controlClass("secondary")} onClick={() => setRetention(null)}>Cancel</button></div>}
    {repair && <div className="maintenance-preview"><h3>Repair preview</h3><p>{repair.actions.length} actions; reclaim about {size(repair.reclaimBytes)}. Only missing metadata state, incomplete writes, cache, and logs can change.</p>{repair.actions.slice(0, 8).map((action, index) => <small key={index}>{action.kind} · {size(action.bytes)}</small>)}<button className={controlClass("primary")} disabled={working || !repair.actions.length} onClick={() => void executeRepair()}><ShieldCheck/>Apply safe repair</button><button className={controlClass("secondary")} onClick={() => setRepair(null)}>Cancel</button></div>}
    <div className="support-bundle-form"><h3>Support bundle details</h3><p>Select aggregate diagnostics only. Homestead OS never uploads this bundle; inspect the preview before downloading it.</p><div className="support-categories">{[["system-health", "System health"], ["data-integrity", "Data integrity"], ["backup-recovery", "Backup and recovery"]].map(([value, label]) => <label key={value}><input type="checkbox" checked={supportCategories.includes(value)} onChange={() => toggleSupportCategory(value)} />{label}</label>)}</div><label>Support case ID (optional)<input value={supportCaseId} onChange={event => setSupportCaseId(event.target.value)} maxLength={80} /></label><label>Reproduction steps (optional)<textarea value={reproductionSteps} onChange={event => setReproductionSteps(event.target.value)} maxLength={2000} placeholder="Describe visible steps and results. Do not include names, passwords, paths, or private record content." /></label></div>
    {supportPreview && <div className="maintenance-preview support-preview"><h3>Redacted support-bundle preview</h3><p>{supportPreview.format} / app {supportPreview.applicationVersion} / {supportPreview.platform}</p><p>Included: {supportPreview.includedCategories.join(", ") || "the default aggregate categories"}.</p>{supportPreview.supportCaseId && <small>Case ID: {supportPreview.supportCaseId}</small>}{supportPreview.reproductionSteps && <small>Steps: {supportPreview.reproductionSteps}</small>}<small>{supportPreview.privacy}</small><button className={controlClass("primary")} onClick={downloadSupport}><FileDown/>Download reviewed bundle</button><button className={controlClass("secondary")} onClick={() => setSupportPreview(null)}>Discard preview</button></div>}
  </section>;
}
