import { useEffect, useState } from "react";
import { History, RotateCcw, ShieldAlert } from "lucide-react";
import {
  applyRestore,
  listRestoreReports,
  previewRestore,
  rollbackRestore,
  type BackupDestination,
  type RecoveryReport,
  type RestorePreview,
} from "./backupClient";
import { controlClass } from "./controlSystem";
import "./restoreSettings.css";

export function RestorePanel({ destinations }: { destinations: BackupDestination[] }) {
  const [archivePath, setArchivePath] = useState("");
  const [passphrase, setPassphrase] = useState("");
  const [mode, setMode] = useState<RestorePreview["mode"]>("full");
  const [owners, setOwners] = useState("");
  const [safetyDestinationId, setSafetyDestinationId] = useState("");
  const [preview, setPreview] = useState<RestorePreview | null>(null);
  const [resolutions, setResolutions] = useState<Record<string, "use-backup" | "keep-current">>({});
  const [reports, setReports] = useState<RecoveryReport[]>([]);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [working, setWorking] = useState(false);

  useEffect(() => {
    setSafetyDestinationId(current => current || destinations.find(item => item.status === "available")?.id || "");
    void listRestoreReports().then(setReports).catch(() => undefined);
  }, [destinations]);

  async function inspect() {
    setWorking(true); setError(""); setMessage(""); setPreview(null);
    try {
      const result = await previewRestore({
        archivePath: archivePath.trim(), passphrase, mode,
        selectedOwners: mode === "selected" ? owners.split(",").map(value => value.trim()).filter(Boolean) : [],
      });
      setPreview(result);
      setResolutions(Object.fromEntries(result.conflicts.map(conflict => [conflict.recordId, "keep-current"])));
      setMessage("Backup validated in a temporary workspace. Review this plan before applying it.");
    } catch (value) { setError(value instanceof Error ? value.message : String(value)); }
    finally { setWorking(false); }
  }

  async function apply() {
    if (!preview || !safetyDestinationId) return;
    setWorking(true); setError(""); setMessage("");
    try {
      const report = await applyRestore(preview.restoreId, {
        passphrase, safetyDestinationId, confirmation: preview.confirmation, resolutions,
      });
      setReports(current => [report, ...current.filter(item => item.restoreId !== report.restoreId)]);
      setPreview(null); setPassphrase("");
      setMessage("Restore completed with verified links, attachments, schema, and owner authorization. Sign in again if accounts changed.");
    } catch (value) { setError(value instanceof Error ? value.message : String(value)); }
    finally { setWorking(false); }
  }

  async function rollback(report: RecoveryReport) {
    const phrase = window.prompt("Enter the recovery passphrase for the automatic safety backup.");
    if (!phrase) return;
    setWorking(true); setError(""); setMessage("");
    try {
      const rolledBack = await rollbackRestore(report.restoreId, phrase);
      setReports(current => [rolledBack, ...current.filter(item => item.restoreId !== report.restoreId)]);
      setMessage("Rollback completed and passed integrity validation.");
    } catch (value) { setError(value instanceof Error ? value.message : String(value)); }
    finally { setWorking(false); }
  }

  return <section className="backup-panel restore-panel">
    <div className="backup-heading"><ShieldAlert/><div><h2>Verified restore</h2><p>Validate first, resolve conflicts, make a safety backup, then restore.</p></div></div>
    {message && <p className="backup-message" role="status">{message}</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
    <div className="restore-fields">
      <label>Encrypted backup path<input value={archivePath} onChange={event => { setArchivePath(event.target.value); setPreview(null); }} placeholder="D:\Farm Backups\backup.homestead.age" /></label>
      <label>Restore mode<select value={mode} onChange={event => { setMode(event.target.value as RestorePreview["mode"]); setPreview(null); }}>
        <option value="full">Full replacement</option>
        <option value="selected">Selected record owners</option>
        <option value="new-installation">New installation</option>
      </select></label>
      {mode === "selected" && <label>Record owners, comma separated<input value={owners} onChange={event => { setOwners(event.target.value); setPreview(null); }} placeholder="tasks, calendar" /></label>}
      <label>Backup passphrase<input type="password" autoComplete="off" minLength={12} value={passphrase} onChange={event => { setPassphrase(event.target.value); setPreview(null); }} /></label>
      <label>Safety-backup destination<select value={safetyDestinationId} onChange={event => setSafetyDestinationId(event.target.value)}>
        <option value="">Choose an available destination</option>
        {destinations.filter(item => item.status === "available").map(item => <option value={item.id} key={item.id}>{item.label}</option>)}
      </select></label>
    </div>
    {!preview && <button className={controlClass("primary")} disabled={working || passphrase.length < 12 || !archivePath.trim()} onClick={() => void inspect()}><ShieldAlert/>Validate and preview</button>}
    {preview && <div className="restore-preview">
      <h3>Restore plan</h3>
      <p><b>{preview.recordCount}</b> records and <b>{preview.attachmentCount}</b> attachments · schema {preview.migrationFrom} → {preview.migrationTo}{preview.migrationRequired ? " (migration required)" : ""}</p>
      <p>Source installation: {preview.sourceInstallationId}<br/>Source farm: {preview.sourceFarmContextId}</p>
      {preview.conflicts.length ? <div><b>{preview.conflicts.length} conflicts require a choice</b>{preview.conflicts.map(conflict => <label key={conflict.recordId}>{conflict.owner} · {conflict.recordId} · {conflict.kind}<select value={resolutions[conflict.recordId]} onChange={event => setResolutions(current => ({ ...current, [conflict.recordId]: event.target.value as "use-backup" | "keep-current" }))}><option value="keep-current">Keep current</option><option value="use-backup">Use backup</option></select></label>)}</div> : <p>No ambiguous record conflicts detected.</p>}
      <p className="restore-warning">Applying this plan changes canonical data. Homestead OS first creates and verifies an encrypted safety backup. Full restore replaces accounts and signs out current sessions.</p>
      <button className={controlClass("destructive")} disabled={working || !safetyDestinationId} onClick={() => void apply()}><RotateCcw/>Create safety backup and restore</button>
      <button className={controlClass("secondary")} disabled={working} onClick={() => setPreview(null)}>Discard preview</button>
    </div>}
    <div className="restore-reports"><h3><History/>Recovery reports</h3>{reports.map(report => <article key={report.restoreId}><div><b>{report.status} · {report.mode}</b><small>{report.restoredRecords} records · {report.restoredAttachments} attachments · {report.keptCurrentConflicts} kept conflicts</small><small>Safety backup: {report.safetyBackupPath}</small></div>{report.rollbackAvailable && <button className={controlClass("secondary")} disabled={working} onClick={() => void rollback(report)}><RotateCcw/>Rollback</button>}</article>)}</div>
  </section>;
}
