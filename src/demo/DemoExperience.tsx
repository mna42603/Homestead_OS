import { useState, type ReactNode } from "react";
import { AlertTriangle, Download, Info, RotateCcw } from "lucide-react";
import { DEMO_BUILD_VERSION, DEMO_DISCLOSURE_VERSION } from "./demoRegistry";
import type { DemoStorageRuntime } from "./demoStorage";
import "./demo.css";

const disclosure = [
  "This is an unstable preview, not the production Homestead OS.",
  "Information stays in this browser only and is not synchronized or backed up.",
  "Clearing browser data, changing browsers, or resetting the demo can remove your changes.",
  "Features may be incomplete, simulated, unavailable, or change without notice.",
  "The local export is for troubleshooting and preservation only; it is not a supported full-install conversion package.",
];

export function DemoUnavailable({ title, children }: { title: string; children: ReactNode }) {
  return <section className="demo-unavailable" data-feedback-id="demo.unavailable-integration">
    <Info aria-hidden="true" /><div><strong>{title}</strong><p>{children}</p></div>
  </section>;
}

export function DemoExperience({ storage, children }: { storage: DemoStorageRuntime; children: ReactNode }) {
  const [acknowledged, setAcknowledged] = useState(storage.acknowledgementCurrent());
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [resetConfirmed, setResetConfirmed] = useState(false);
  const storageState = storage.state;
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

  return <>
    <aside className="demo-banner" role="status" data-feedback-id="demo.disclosure-banner">
      <AlertTriangle aria-hidden="true" />
      <div className="demo-banner-copy">
        <strong>Demo / Preview — unstable browser-local data</strong>
        <span>Not production. Not backed up or synchronized. Build {DEMO_BUILD_VERSION} · Local tester</span>
      </div>
      <div className="demo-banner-actions">
        <button type="button" onClick={() => setDetailsOpen(true)}>Details</button>
        <button type="button" onClick={() => storage.downloadExport()}><Download /> Export</button>
        <button type="button" onClick={() => setResetOpen(true)}><RotateCcw /> Reset</button>
      </div>
    </aside>
    {children}
    {(!acknowledged || detailsOpen) && <div className="modal-backdrop demo-disclosure-backdrop" role="presentation">
      <section className="demo-disclosure" role="dialog" aria-modal="true" aria-labelledby="demo-disclosure-title" data-feedback-id="demo.disclosure-dialog">
        <p className="eyebrow">DEMO / PREVIEW</p>
        <h1 id="demo-disclosure-title">Know what this preview is before you begin</h1>
        <ul>{disclosure.map((item) => <li key={item}>{item}</li>)}</ul>
        <p className="demo-version">Disclosure version {DEMO_DISCLOSURE_VERSION}</p>
        <div className="demo-modal-actions">
          {acknowledged && <button type="button" className="secondary-button" onClick={() => setDetailsOpen(false)}>Close</button>}
          {!acknowledged && <button type="button" className="primary-button" onClick={() => { storage.acknowledge(); setAcknowledged(true); setDetailsOpen(false); }}>I understand — enter the demo</button>}
        </div>
      </section>
    </div>}
    {resetOpen && <div className="modal-backdrop" role="presentation">
      <section className="demo-disclosure" role="dialog" aria-modal="true" aria-labelledby="demo-reset-title" data-feedback-id="demo.reset-dialog">
        <p className="eyebrow">DESTRUCTIVE ACTION</p><h2 id="demo-reset-title">Reset this browser-local demo?</h2>
        <p>Reset restores the original synthetic starter records and permanently removes changes made in this browser.</p>
        <button type="button" className="secondary-button" onClick={() => storage.downloadExport()}><Download /> Export before reset</button>
        <label className="demo-reset-confirm"><input type="checkbox" checked={resetConfirmed} onChange={(event) => setResetConfirmed(event.target.checked)} /> I understand my local demo changes will be permanently replaced.</label>
        <div className="demo-modal-actions">
          <button type="button" className="secondary-button" onClick={() => { setResetOpen(false); setResetConfirmed(false); }}>Cancel</button>
          <button type="button" className="danger-button" disabled={!resetConfirmed} onClick={performReset}>Reset demo data</button>
        </div>
      </section>
    </div>}
  </>;
}
