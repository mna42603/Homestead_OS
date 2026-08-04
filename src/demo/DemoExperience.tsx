import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, Download, Info, RotateCcw, X } from "lucide-react";
import { DEMO_BUILD_VERSION, DEMO_DISCLOSURE_VERSION } from "./demoRegistry";
import type { DemoStorageRuntime } from "./demoStorage";
import "./demo.css";
import { appRuntime } from "./appMode";
import { fetchDemoAccessSession, type DemoAccessSession } from "./demoAccess";
import { FeedbackExperience } from "./FeedbackExperience";
import { useModalSurface } from "../components/AccessibleDialog";

const disclosure = [
  "This is an unstable preview, not the production Homestead OS.",
  "Information stays in this browser only and is not synchronized or backed up.",
  "Clearing browser data, changing browsers, or resetting the demo can remove your changes.",
  "Features may be incomplete, simulated, unavailable, or change without notice.",
  "The local export is for troubleshooting and preservation only; it is not a supported full-install conversion package.",
  "Private-preview access is personal. Do not forward invitations, share credentials or the demo URL, or distribute screenshots or recordings without permission.",
  "Access may be revoked at any time. Revocation prevents future use but cannot erase files or screenshots already viewed or saved.",
  "Only feedback you preview and explicitly confirm is sent to the private NAS inbox. Browser-local operational records are not uploaded.",
  "An authorized owner may review, redact, merge, reject, defer, and publish approved feedback to the public project issue tracker. Contact details and screenshots are private by default and are never published automatically.",
];

export function DemoUnavailable({ title, children }: { title: string; children: ReactNode }) {
  return <section className="demo-unavailable" data-feedback-id="demo.unavailable-integration" data-feedback-type="message" data-feedback-label={title}>
    <Info aria-hidden="true" /><div><strong>{title}</strong><p>{children}</p></div>
  </section>;
}

export function DemoExperience({ storage, children }: { storage: DemoStorageRuntime; children: ReactNode }) {
  const [acknowledged, setAcknowledged] = useState(storage.acknowledgementCurrent());
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [resetConfirmed, setResetConfirmed] = useState(false);
  const [bannerVisible, setBannerVisible] = useState(true);
  const [access, setAccess] = useState<DemoAccessSession | null>(null);
  const storageState = storage.state;
  const disclosureDialogRef = useRef<HTMLElement | null>(null);
  const resetDialogRef = useRef<HTMLElement | null>(null);
  useModalSurface(!acknowledged || detailsOpen, () => { if (acknowledged) setDetailsOpen(false); }, disclosureDialogRef, undefined, { closeOnEscape: acknowledged });
  useModalSurface(resetOpen, () => { setResetOpen(false); setResetConfirmed(false); }, resetDialogRef);

  useEffect(() => {
    document.documentElement.classList.toggle("demo-banner-dismissed", !bannerVisible);
    return () => document.documentElement.classList.remove("demo-banner-dismissed");
  }, [bannerVisible]);

  useEffect(() => {
    if (!resetOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setResetOpen(false);
        setResetConfirmed(false);
      }
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [resetOpen]);

  useEffect(() => {
    let active = true;
    const check = () => void fetchDemoAccessSession().then((value) => { if (active) setAccess(value); });
    check();
    const timer = window.setInterval(check, 60_000);
    const onVisible = () => { if (document.visibilityState === "visible") check(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { active = false; window.clearInterval(timer); document.removeEventListener("visibilitychange", onVisible); };
  }, []);
  const performReset = () => {
    storage.reset();
    setResetOpen(false);
    setResetConfirmed(false);
    setAcknowledged(false);
    window.location.hash = "overview";
    window.location.reload();
  };

  if (storageState.state !== "ready") return <main className="demo-blocking-state" data-page-id="page.demo-storage" data-feedback-id="demo.storage-incompatible">
    <AlertTriangle aria-hidden="true" />
    <h1>Preserve this demo data before continuing</h1>
    <p>{storageState.message}</p>
    <p>Homestead OS did not delete or replace the incompatible browser-local records.</p>
    <div className="demo-modal-actions">
      <button type="button" className="secondary-button" onClick={() => storage.downloadRaw()}><Download /> Export preserved data</button>
      <button type="button" className="danger-button" onClick={() => setResetOpen(true)}><RotateCcw /> Reset demo</button>
    </div>
    {resetOpen && <div className="demo-inline-confirm">
      <label><input type="checkbox" checked={resetConfirmed} onChange={(event) => setResetConfirmed(event.target.checked)} /> I understand this permanently replaces the incompatible demo records.</label>
      <button type="button" className="danger-button" disabled={!resetConfirmed} onClick={performReset}>Reset and start over</button>
    </div>}
  </main>;

  if (appRuntime.isHostedDemo && access?.state !== "authenticated") return <>
    <aside className="demo-banner" role="status" data-feedback-id="demo.disclosure-banner">
      <AlertTriangle aria-hidden="true" /><div className="demo-banner-copy"><strong>Demo / Not Production</strong><span>Private preview · {access?.state ?? "checking access"}</span></div>
    </aside>
    <main className="demo-blocking-state" data-page-id="page.demo-access" data-feedback-id="demo.access-locked">
      <AlertTriangle aria-hidden="true" /><h1>{access ? "Private preview access is locked" : "Checking private preview access"}</h1>
      <p>{access?.state === "revoked" ? "This tester access has been revoked or is no longer approved." : access?.state === "expired" ? "This testing session or round has expired." : access?.state === "disabled" ? "The owner has temporarily disabled this preview." : "A current invited-tester session is required to load and edit the hosted demo."}</p>
      <p>Your browser-local records have not been uploaded or deleted.</p>
      <button type="button" className="secondary-button" onClick={() => storage.downloadExport()}><Download /> Export local demo data</button>
    </main>
  </>;

  return <>
    {bannerVisible && <aside className="demo-banner" role="status" data-feedback-id="demo.disclosure-banner">
      <AlertTriangle aria-hidden="true" />
      <div className="demo-banner-copy">
        <strong>Demo / Not Production</strong>
        <span>Browser-local preview data only. Not backed up or synchronized. Build {DEMO_BUILD_VERSION} · {access?.alias ?? "Local tester"}</span>
      </div>
      <div className="demo-banner-actions">
        <button type="button" onClick={() => setDetailsOpen(true)}>Details</button>
        <button type="button" onClick={() => storage.downloadExport()}><Download /> Export</button>
        <button type="button" onClick={() => setResetOpen(true)}><RotateCcw /> Reset</button>
        <button type="button" className="demo-banner-dismiss" aria-label="Dismiss demo notice" title="Dismiss demo notice" onClick={() => setBannerVisible(false)}><X aria-hidden="true" /></button>
      </div>
    </aside>}
    {children}
    <FeedbackExperience storage={storage} />
    {(!acknowledged || detailsOpen) && createPortal(<div className="modal-backdrop demo-disclosure-backdrop" role="presentation">
      <section ref={disclosureDialogRef} className="demo-disclosure" role="dialog" aria-modal="true" aria-labelledby="demo-disclosure-title" tabIndex={-1} data-feedback-id="demo.disclosure-dialog">
        <p className="eyebrow">DEMO / PREVIEW</p>
        <h1 id="demo-disclosure-title">Know what this preview is before you begin</h1>
        <ul>{disclosure.map((item) => <li key={item}>{item}</li>)}</ul>
        <p className="demo-version">Disclosure version {DEMO_DISCLOSURE_VERSION}</p>
        <div className="demo-modal-actions">
          {acknowledged && <button type="button" className="secondary-button" onClick={() => setDetailsOpen(false)}>Close</button>}
          {!acknowledged && <button type="button" className="primary-button" onClick={() => { storage.acknowledge(); setAcknowledged(true); setDetailsOpen(false); }}>I understand — enter the demo</button>}
        </div>
      </section>
    </div>, document.body)}
    {resetOpen && createPortal(<div className="modal-backdrop" role="presentation">
      <section ref={resetDialogRef} className="demo-disclosure" role="dialog" aria-modal="true" aria-labelledby="demo-reset-title" tabIndex={-1} data-feedback-id="demo.reset-dialog">
        <p className="eyebrow">DESTRUCTIVE ACTION</p><h2 id="demo-reset-title">Reset this browser-local demo?</h2>
        <p>Reset restores the original synthetic starter records and permanently removes changes made in this browser.</p>
        <button type="button" className="secondary-button" onClick={() => storage.downloadExport()}><Download /> Export before reset</button>
        <label className="demo-reset-confirm"><input type="checkbox" checked={resetConfirmed} onChange={(event) => setResetConfirmed(event.target.checked)} /> I understand my local demo changes will be permanently replaced.</label>
        <div className="demo-modal-actions">
          <button type="button" className="secondary-button" onClick={() => { setResetOpen(false); setResetConfirmed(false); }}>Cancel</button>
          <button type="button" className="danger-button" disabled={!resetConfirmed} onClick={performReset}>Reset demo data</button>
        </div>
      </section>
    </div>, document.body)}
  </>;
}
