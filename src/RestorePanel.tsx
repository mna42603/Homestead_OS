import { useEffect, useState } from "react";
import { History, RotateCcw, ShieldAlert } from "lucide-react";
import {
  applyRestore,
  listRestoreReports,
  listBackups,
  previewRestore,
  rollbackRestore,
  type BackupDestination,
  type RecoveryReport,
  type RestorePreview,
  type BackupRun,
} from "./backupClient";
import { controlClass } from "./controlSystem";
import { confirmAccountPassword } from "./userAccounts";
import "./restoreSettings.css";

export function RestorePanel({ destinations, knownBackups }: { destinations: BackupDestination[]; knownBackups?: BackupRun[] }) {
  const [archivePath, setArchivePath] = useState("");
  const [passphrase, setPassphrase] = useState("");
  const [accountPassword, setAccountPassword] = useState("");
  const [mode, setMode] = useState<RestorePreview["mode"]>("full");
  const [owners, setOwners] = useState("");
  const [safetyDestinationId, setSafetyDestinationId] = useState("");
  const [preview, setPreview] = useState<RestorePreview | null>(null);
  const [resolutions, setResolutions] = useState<Record<string, "use-backup" | "keep-current">>({});
  const [reports, setReports] = useState<RecoveryReport[]>([]);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [working, setWorking] = useState(false);
  const [loadedBackups, setBackups] = useState<BackupRun[]>([]);
  const backups = (knownBackups ?? loadedBackups).filter(item => item.status === "complete" && item.archivePath);

  useEffect(() => {
    if (knownBackups !== undefined) return;
    let mounted = true;
    void listBackups().then(items => { if (mounted) setBackups(items.filter(item => item.status === "complete" && item.archivePath)); }).catch(() => undefined);
    return () => { mounted = false; };
  }, [knownBackups]);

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
      setResolutions({});
      setMessage("Backup validated in a temporary workspace. Review this plan before applying it.");
    } catch (value) { setError(value instanceof Error ? value.message : String(value)); }
    finally { setWorking(false); }
  }

  async function apply() {
    if (!preview || !safetyDestinationId || preview.conflicts.some(conflict => !resolutions[conflict.recordId])) return;
    setWorking(true); setError(""); setMessage("");
    try {
      await confirmAccountPassword(accountPassword);
      const report = await applyRestore(preview.restoreId, {
        passphrase, safetyDestinationId, confirmation: preview.confirmation, resolutions,
      });
      setReports(current => [report, ...current.filter(item => item.restoreId !== report.restoreId)]);
      setPreview(null); setPassphrase(""); setAccountPassword("");
      setMessage("Restore completed with verified links, attachments, schema, and owner authorization. Sign in again if accounts changed.");
      window.location.reload();
    } catch (value) { setError(value instanceof Error ? value.message : String(value)); }
    finally { setWorking(false); }
  }

  async function rollback(report: RecoveryReport) {
    const phrase = passphrase;
    if (!phrase) return;
    setWorking(true); setError(""); setMessage("");
    try {
      await confirmAccountPassword(accountPassword);
      const rolledBack = await rollbackRestore(report.restoreId, phrase);
      setReports(current => [rolledBack, ...current.filter(item => item.restoreId !== report.restoreId)]);
      setMessage("Rollback completed and passed integrity validation.");
      setPassphrase(""); setAccountPassword(""); window.location.reload();
    } catch (value) { setError(value instanceof Error ? value.message : String(value)); }
    finally { setWorking(false); }
  }

  return <section className="backup-panel restore-panel">
    <div className="backup-heading"><ShieldAlert/><div><h2>Verified restore</h2><p>Validate first, resolve conflicts, make a safety backup, then restore.</p></div></div>
    {message && <p className="backup-message" role="status">{message}</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
    {working && <p role="status">Recovery is working. Large backups can take several minutes. Keep Homestead OS and the backup destination open until verification finishes.</p>}
    {mode === "selected" && <p>Selected recovery restores records only. If the selected modules have shared documents, use full replacement so records and evidence stay together.</p>}
    <fieldset className="restore-fields" disabled={working} aria-label="Restore settings">
      {backups.length > 0 && <label>Saved backup<select disabled={working} value={backups.some(item => item.archivePath === archivePath) ? archivePath : ""} onChange={event => { setArchivePath(event.target.value); setPreview(null); }}>
        <option value="">Choose a backup or enter a path below</option>
        {backups.map(item => <option key={item.id} value={item.archivePath!}>{new Date(item.completedAt ?? item.createdAt).toLocaleString()} · {item.kind} · {destinations.find(destination => destination.id === item.destinationId)?.label ?? "Saved destination"}</option>)}
      </select><small>The backup is checked again before it can be restored.</small></label>}
      <label>Encrypted backup path<input value={archivePath} onChange={event => { setArchivePath(event.target.value); setPreview(null); }} placeholder="D:\Farm Backups\backup.homestead.age" /></label>
      <label>Restore mode<select value={mode} onChange={event => { setMode(event.target.value as RestorePreview["mode"]); setPreview(null); }}>
        <option value="full">Full replacement</option>
        <option value="selected">Selected record owners</option>
        <option value="new-installation">New installation</option>
      </select></label>
      {mode === "selected" && <label>Record owners, comma separated<input value={owners} onChange={event => { setOwners(event.target.value); setPreview(null); }} placeholder="tasks, calendar" /></label>}
      <label>Backup passphrase<input type="password" autoComplete="off" minLength={12} value={passphrase} onChange={event => { setPassphrase(event.target.value); setPreview(null); }} /></label>
      <label>Current account password<input type="password" autoComplete="current-password" value={accountPassword} onChange={event => setAccountPassword(event.target.value)} /><small>Required to apply a restore or roll it back. For rollback, enter the safety backup's passphrase above.</small></label>
      <label>Safety-backup destination<select value={safetyDestinationId} onChange={event => setSafetyDestinationId(event.target.value)}>
        <option value="">Choose an available destination</option>
        {destinations.filter(item => item.status === "available").map(item => <option value={item.id} key={item.id}>{item.label}</option>)}
      </select></label>
    </fieldset>
    {!preview && <button className={controlClass("primary")} disabled={working || passphrase.length < 12 || !archivePath.trim()} onClick={() => void inspect()}><ShieldAlert/>Validate and preview</button>}
    {preview && <div className="restore-preview">
      <h3>Restore plan</h3>
      <p><b>{preview.recordCount}</b> records and <b>{preview.attachmentCount}</b> attachments · schema {preview.migrationFrom} → {preview.migrationTo}{preview.migrationRequired ? " (migration required)" : ""}</p>
      <p>Source installation: {preview.sourceInstallationId}<br/>Source farm: {preview.sourceFarmContextId}</p>
      {preview.conflicts.length ? <div><b>{preview.conflicts.length} conflicts require a choice</b>{preview.conflicts.map(conflict => <label key={conflict.recordId}>{conflict.owner} · {conflict.recordId} · {conflict.kind}<select value={resolutions[conflict.recordId] ?? ""} onChange={event => setResolutions(current => ({ ...current, [conflict.recordId]: event.target.value as "use-backup" | "keep-current" }))}><option value="" disabled>Choose how to resolve this conflict</option><option value="keep-current">Keep current</option><option value="use-backup">Use backup</option></select></label>)}</div> : <p>No ambiguous record conflicts detected.</p>}
      <p className="restore-warning">Applying this plan changes canonical data. Homestead OS first creates and verifies an encrypted safety backup. Full restore replaces accounts and signs out current sessions.</p>
      <button className={controlClass("destructive")} disabled={working || !safetyDestinationId || !accountPassword || preview.conflicts.some(conflict => !resolutions[conflict.recordId])} onClick={() => void apply()}><RotateCcw/>Create safety backup and restore</button>
      <button className={controlClass("secondary")} disabled={working} onClick={() => setPreview(null)}>Discard preview</button>
    </div>}
    <div className="restore-reports"><h3><History/>Recovery reports</h3>{reports.map(report => <article key={report.restoreId}><div><b>{report.status} · {report.mode}</b>{report.status === "failed" ? <small role="alert">{report.errorMessage ?? "Recovery did not finish. Use the recorded safety backup to roll back."}</small> : <small>{report.restoredRecords} records · {report.restoredAttachments} attachments · {report.keptCurrentConflicts} kept conflicts</small>}<small>Safety backup: {report.safetyBackupPath}</small></div>{report.rollbackAvailable && <button className={controlClass("secondary")} disabled={working || !passphrase || !accountPassword} onClick={() => void rollback(report)}><RotateCcw/>Rollback</button>}</article>)}</div>
  </section>;
}
