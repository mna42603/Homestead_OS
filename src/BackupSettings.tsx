import { useEffect, useMemo, useRef, useState } from "react";
import { Archive, Ban, CheckCircle2, DatabaseBackup, FolderCheck, HardDrive, LoaderCircle, RefreshCw, ShieldCheck } from "lucide-react";
import { activeBackup, cancelBackup, createFullBackup, listBackupDestinations, listBackups, platformPathGuidance, saveBackupDestination, testBackupDestination, type BackupDestination, type BackupDestinationKind, type BackupRun } from "./backupClient";
import { controlClass } from "./controlSystem";
import "./backupSettings.css";
import { RestorePanel } from "./RestorePanel";
import { BackupOperationsPanel } from "./BackupOperationsPanel";
import { RemoteBackupPanel } from "./RemoteBackupPanel";
import { OperationalState } from "./OperationalState";

const kindLabels: Record<BackupDestinationKind, string> = {
  folder: "Local folder", "removable-drive": "Removable drive",
  "mounted-nas": "Mounted NAS folder", "cloud-sync-folder": "Cloud-sync folder",
};
const bytes = (value: number | null) =>
  value === null ? "Space unavailable" : (value / 1024 / 1024 / 1024).toFixed(1) + " GiB available";

export function BackupSettings() {
  const [destinations, setDestinations] = useState<BackupDestination[]>([]);
  const [history, setHistory] = useState<BackupRun[]>([]);
  const [label, setLabel] = useState("Primary backup");
  const [kind, setKind] = useState<BackupDestinationKind>("folder");
  const [path, setPath] = useState("");
  const [selected, setSelected] = useState("");
  const [passphrase, setPassphrase] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [creating, setCreating] = useState(false);
  const createPending = useRef(false);
  const running = useMemo(() => history.find(activeBackup) ?? null, [history]);

  async function refresh() {
    try {
      const [nextDestinations, nextHistory] = await Promise.all([listBackupDestinations(), listBackups()]);
      setDestinations(nextDestinations); setHistory(nextHistory);
      setSelected(current => current || nextDestinations[0]?.id || "");
    } catch (value) { setError(value instanceof Error ? value.message : String(value)); }
  }
  useEffect(() => { void refresh(); }, []);
  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => void refresh(), 750);
    return () => window.clearInterval(timer);
  }, [running?.id]);

  async function addDestination(event: React.FormEvent) {
    event.preventDefault(); setSaving(true); setError(""); setMessage("");
    try {
      const saved = await saveBackupDestination({ label: label.trim(), kind, path: path.trim() });
      const tested = await testBackupDestination(saved.id);
      await refresh(); setSelected(saved.id);
      setMessage(tested.status === "available" ? "Destination saved and writable." : tested.lastError ?? "Destination needs attention.");
    } catch (value) { setError(value instanceof Error ? value.message : String(value)); }
    finally { setSaving(false); }
  }
  async function testDestination(id: string) {
    setError(""); setMessage("");
    try {
      const result = await testBackupDestination(id); await refresh();
      setMessage(result.status === "available" ? "Destination is writable and has enough space." : result.lastError ?? "Destination is unavailable.");
    } catch (value) { setError(value instanceof Error ? value.message : String(value)); }
  }
  async function create() {
    if (createPending.current || running) return;
    if (!selected || passphrase.length < 12) {
      setError("Choose an available destination and enter a passphrase of at least 12 characters."); return;
    }
    createPending.current = true; setCreating(true);
    const runId = "backup:" + crypto.randomUUID();
    setError(""); setMessage("Backup started. Keep this computer and destination connected.");
    setHistory(current => [{
      id: runId, farmContextId: "", destinationId: selected, kind: "full", parentBackupId: null,
      status: "planned", progressPercent: 0, cancellationRequested: false, archivePath: null,
      manifest: null, errorCode: null, errorMessage: null, createdAt: new Date().toISOString(),
      startedAt: new Date().toISOString(), completedAt: null,
    }, ...current]);
    try {
      await createFullBackup(runId, selected, passphrase); setPassphrase("");
      setMessage("Backup completed and passed final verification.");
    } catch (value) { setMessage(""); setError(value instanceof Error ? value.message : String(value)); }
    finally { await refresh(); createPending.current = false; setCreating(false); }
  }
  async function cancel() {
    if (!running) return;
    try {
      await cancelBackup(running.id);
      setMessage("Cancellation requested. The protected step will finish, but no archive will be shown as complete.");
      await refresh();
    } catch (value) { setError(value instanceof Error ? value.message : String(value)); }
  }

  return <div className="backup-settings">
    <section className="page-title"><div><span className="eyebrow">Protected local recovery</span><h1>Backups</h1><p>Create verified, encrypted backups without choosing a cloud vendor.</p></div><ShieldCheck /></section>
    {message && <p className="backup-message" role="status">{message}</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
    <section className="backup-grid">
      <form className="backup-panel" onSubmit={addDestination}>
        <div className="backup-heading"><FolderCheck/><div><h2>Add a destination</h2><p>Folders must already be mounted on this computer.</p></div></div>
        <label>Name<input value={label} onChange={event => setLabel(event.target.value)} maxLength={80} required /></label>
        <label>Destination type<select value={kind} onChange={event => setKind(event.target.value as BackupDestinationKind)}>
          {Object.entries(kindLabels).map(([value, text]) => <option value={value} key={value}>{text}</option>)}
        </select></label>
        <label>Absolute folder path<input value={path} onChange={event => setPath(event.target.value)} placeholder={/Mac/.test(navigator.userAgent) ? "/Volumes/Farm Backups" : "D:\\Farm Backups"} required /></label>
        <small>{platformPathGuidance()}</small>
        <button className={controlClass("primary")} disabled={saving}>{saving ? <LoaderCircle className="spin"/> : <HardDrive/>}Save and test</button>
      </form>
      <section className="backup-panel">
        <div className="backup-heading"><DatabaseBackup/><div><h2>Manual full backup</h2><p>Database, history, and active attachments.</p></div></div>
        <label>Destination<select value={selected} onChange={event => setSelected(event.target.value)}>
          <option value="">Choose destination</option>
          {destinations.map(item => <option key={item.id} value={item.id}>{item.label} · {item.status}</option>)}
        </select></label>
        <label>Recovery passphrase<input type="password" autoComplete="new-password" value={passphrase} onChange={event => setPassphrase(event.target.value)} minLength={12} /></label>
        <small>The passphrase is never saved. Losing it makes the backup unrecoverable.</small>
        {running ? <div className="backup-progress"><div><b>{running.status}</b><span>{running.progressPercent}%</span></div><progress value={running.progressPercent} max={100}/><button className={controlClass("secondary")} onClick={() => void cancel()}><Ban/>Cancel safely</button></div>
          : <button className={controlClass("primary")} onClick={() => void create()} disabled={creating || !destinations.some(item => item.id === selected && item.status === "available")}><Archive/>Create and verify backup</button>}
      </section>
    </section>
    <section className="backup-panel destination-list">
      <div className="backup-heading"><HardDrive/><div><h2>Destinations</h2><p>Availability is tested from the Homestead OS host.</p></div></div>
      {destinations.length ? destinations.map(item => <article key={item.id}>
        <span className={"destination-state " + item.status}>{item.status === "available" ? <CheckCircle2/> : <HardDrive/>}</span>
        <div><b>{item.label}</b><small>{kindLabels[item.kind]} · {item.path}</small><small>{bytes(item.availableBytes)}{item.lastError ? " · " + item.lastError : ""}</small></div>
        <button className={controlClass("secondary")} onClick={() => void testDestination(item.id)}><RefreshCw/>Test</button>
      </article>) : <OperationalState kind="setup" title="Add a backup destination" detail="Choose a mounted local folder or removable drive, then Homestead OS will test it before it can receive a backup." />}
    </section>
    <RestorePanel destinations={destinations} knownBackups={history} />
    <BackupOperationsPanel destinations={destinations} />
    <RemoteBackupPanel history={history} />
    <section className="backup-panel backup-history">
      <div className="backup-heading"><Archive/><div><h2>Backup history</h2><p>Only finalized and verified archives are marked complete.</p></div></div>
      {history.length ? history.map(run => <article key={run.id}>
        <span className={"run-state " + run.status}>{run.status === "complete" ? <CheckCircle2/> : run.status === "failed" || run.status === "interrupted" ? <Ban/> : <LoaderCircle/>}</span>
        <div><b>{run.status} · {run.kind}</b><small>{new Date(run.createdAt).toLocaleString()} · {run.progressPercent}%</small><small>{run.archivePath ?? run.errorMessage ?? "Archive not finalized"}</small></div>
        <small>{run.manifest ? run.manifest.entries.length + " entries · schema " + run.manifest.dataSchemaVersion : ""}</small>
      </article>) : <OperationalState kind="empty" title="No backup attempts recorded" detail="After a tested destination is available, create and verify the first encrypted backup from this page." />}
    </section>
    <section className="backup-policy"><h2>Attachment and secret policy</h2><p>Active attachment files are required and included. Missing files stop the backup. Password verifiers remain encrypted; login sessions and provider credentials are excluded. Cloud-sync folders are treated only as mounted folders—Homestead OS does not contact or assume a cloud vendor.</p></section>
  </div>;
}
