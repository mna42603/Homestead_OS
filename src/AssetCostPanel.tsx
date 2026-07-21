import { useEffect, useMemo, useState } from "react";
import { CircleDollarSign, Link2Off, TriangleAlert } from "lucide-react";
import type { FarmAsset } from "./assetStorage";
import { deriveAssetCostSummary } from "./financialAssetLinks";
import type { Participant } from "./participants";

const money = (value: number | null) => value === null ? "Restricted" : `$${(value / 100).toFixed(2)}`;

export function AssetCostPanel({ asset, viewer }: { asset: FarmAsset; viewer: Participant | null }) {
  const [revision, setRevision] = useState(0), [vendor, setVendor] = useState(""), [from, setFrom] = useState(""), [to, setTo] = useState("");
  const summary = useMemo(() => deriveAssetCostSummary(asset.id, { vendor, from, to, viewer }), [asset.id, vendor, from, to, viewer, revision]);
  useEffect(() => { const refresh = () => setRevision((value) => value + 1); window.addEventListener("hearthland-expenses-change", refresh); return () => window.removeEventListener("hearthland-expenses-change", refresh); }, []);
  if (summary.restricted) return <section className="asset-cost-panel restricted-note"><CircleDollarSign /><span>Lifecycle costs and payment details are restricted to household managers.</span></section>;
  return <section className="asset-cost-panel">
    <header><div><h4><CircleDollarSign />Lifecycle costs</h4><p>Derived from authoritative expense allocations.</p></div></header>
    <div className="asset-cost-totals"><span><small>Acquisition</small><b>{money(summary.acquisitionCents)}</b></span><span><small>Maintenance</small><b>{money(summary.maintenanceCents)}</b></span><span><small>Parts</small><b>{money(summary.partsCents)}</b></span><span><small>Fuel & operating</small><b>{money(summary.fuelOperatingCents)}</b></span><span><small>Total recorded</small><b>{money(summary.totalLifecycleCents)}</b></span></div>
    <div className="asset-cost-filters"><label>Vendor<input value={vendor} onChange={(event) => setVendor(event.target.value)} placeholder="Filter vendor" /></label><label>From<input type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></label><label>To<input type="date" value={to} onChange={(event) => setTo(event.target.value)} /></label></div>
    {summary.warnings.map((warning) => <p className="link-warning" key={`${warning.expenseId}:${warning.allocationId}:${warning.field}`}><TriangleAlert />{warning.message}</p>)}
    <div className="asset-cost-history">{summary.entries.length ? summary.entries.map((entry) => <article key={entry.allocationId}><div><b>{entry.vendor}</b><small>{entry.date} · {entry.category.replace("-", " ")}</small><span>{entry.description || "Recorded expense"}{entry.maintenanceHistoryId ? " · linked maintenance history" : entry.maintenancePlanId ? " · linked maintenance plan" : ""}</span></div><strong>{money(entry.amountCents)}</strong></article>) : <p><Link2Off />No linked costs match these filters.</p>}</div>
  </section>;
}
