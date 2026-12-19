import { useEffect, useMemo, useState } from "react";
import { Download, FileKey2, RefreshCw, ShieldCheck } from "lucide-react";
import { appRuntime } from "./demo/appMode";
import { localApiRequest } from "./localApi";
import { controlClass } from "./controlSystem";
import { deriveUpdateView, type InstalledRelease, type Release } from "./updateCenterModel";

const installed: InstalledRelease = { version: "0.1.0", build: "commercial-v1", schemaVersion: 14, platform: "windows", architecture: "x64", channel: "stable" };
const demoRelease: Release = { version: "0.1.1", publishedAt: "2026-07-20T00:00:00Z", channel: "stable", platform: "windows", architecture: "x64", schemaVersion: 14, packageSha256: "synthetic-demo-release", manifestFreshUntil: "2099-01-01T00:00:00Z", requiresBackup: true, changes: [{ version: "0.1.1", category: "security", summary: "Synthetic example of signed release verification.", modules: ["Shell"] }, { version: "0.1.1", category: "fix", summary: "Synthetic example of a recovery-safe update note.", modules: ["Backups", "Updates"] }] };
type EntitlementStatus = { state: "current" | "expired" | "invalid-recovery"; coverageEndsAt: string | null; dataAccessGuarantee: string };
const formatDate = (value: string | null | undefined) => value ? new Date(value).toLocaleString() : "Not available";

export function UpdateCenter({ onReplayWalkthrough }: { onReplayWalkthrough?: () => void }) {
  const [entitlement, setEntitlement] = useState<EntitlementStatus | null>(null);
  const [statusError, setStatusError] = useState("");
  useEffect(() => {
    if (appRuntime.isDemo) return;
    let active = true;
    void localApiRequest<EntitlementStatus>("/api/entitlement").then(value => { if (active) setEntitlement(value); }).catch(() => { if (active) setStatusError("Entitlement status is unavailable while the authenticated local service cannot be reached."); });
    return () => { active = false; };
  }, []);
  const releases = appRuntime.isDemo ? [demoRelease] : [];
  const view = useMemo(() => deriveUpdateView(installed, releases, entitlement?.coverageEndsAt ?? undefined), [releases, entitlement?.coverageEndsAt]);

  return <div className="network-setup" data-feedback-id="update-center.root">
    <section className="page-title"><div><span className="eyebrow">Updates & support</span><h1>Update Center</h1><p>Signed updates are optional. Your installed records and recovery tools remain usable after coverage ends.</p></div><div className="module-page-actions"><button type="button" className={controlClass("secondary")} onClick={onReplayWalkthrough} disabled={!onReplayWalkthrough}>What's New</button><ShieldCheck /></div></section>
    <section className="network-option recommended"><RefreshCw /><div><b>{view.status}</b><span>Installed {installed.version} (build {installed.build}) · {installed.channel} · {installed.platform} {installed.architecture} · data schema {installed.schemaVersion}</span><p>{view.dataAccessGuarantee}</p></div></section>
    {statusError && <p className="form-error" role="status">{statusError}</p>}
    <section className="network-option"><FileKey2 /><div><b>Authorization and coverage</b><span>Entitlement: {entitlement?.state ?? (appRuntime.isDemo ? "synthetic current" : "not confirmed")}; signed coverage ends: {formatDate(entitlement?.coverageEndsAt ?? (appRuntime.isDemo ? "2099-12-31T00:00:00Z" : null))}</span><p>Only an owner with a recently elevated local session may change check settings, import an entitlement, stage a package, or authorize installation. Other participants can read this status only.</p></div></section>
    {view.target ? <section className="network-option"><Download /><div><b>Selected signed target {view.target.version}</b><span>Published {formatDate(view.target.publishedAt)} · manifest fresh through {formatDate(view.target.manifestFreshUntil)} · package digest {view.target.packageSha256}</span><p>{view.skippedVersions.length ? `Cumulative delta includes skipped releases: ${view.skippedVersions.join(", ")}.` : "No releases are skipped."} The manifest binds stable channel, Windows x64 platform, schema compatibility, withdrawal state, publication date, and package digest.</p></div></section> : <section className="network-option"><Download /><div><b>Offline and independently consented checks</b><p>No online source has been enabled here, so no release is offered and no up-to-date claim is made. An owner can use the signed offline manifest/package path. Online checks require an independently consented source under External services.</p></div></section>}
    {view.changes.length > 0 && <section className="tailscale-guide"><h2>Cumulative signed release notes</h2><ul>{view.changes.map(change => <li key={`${change.version}-${change.category}-${change.summary}`}><b>{change.version} · {change.category}</b> — {change.summary} <small>({change.modules.join(", ")})</small></li>)}</ul><p>Review feature, fix, security, privacy, migration, configuration, provider, deprecation, limitation, and platform notes before an owner stages any update.</p></section>}
    <section className="tailscale-guide"><h2>Prepare, renew, or recover</h2><ol><li>Review the signed cumulative notes and compatibility requirements; create and verify a backup when required.</li><li>Use owner-authorized signed download/import and staging only. Homestead OS never installs automatically.</li><li>When a release is outside signed coverage and no authorized offer exists, contact the publisher or import a signed offline entitlement. No price, urgency, or farm data is invented or sent.</li></ol><p>Failed, unsigned, tampered, withdrawn, replayed, wrong-channel, wrong-platform, or incompatible packages are rejected before activation. A failed attempt leaves the installed version and local data usable.</p></section>
  </div>;
}
