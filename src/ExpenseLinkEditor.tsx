import { useMemo, useState } from "react";
import { Link, Link2Off, TriangleAlert } from "lucide-react";
import type { ExpenseAllocation, ExpenseTransaction, FarmAsset } from "./assetStorage";
import { clearOrphanExpenseLinks, expenseLinkWarnings, replaceExpenseAllocations } from "./financialAssetLinks";
import { listMaintenanceHistory, listMaintenancePlans } from "./maintenanceStorage";

export function ExpenseLinkEditor({ expense, assets }: { expense: ExpenseTransaction; assets: FarmAsset[] }) {
  const [open, setOpen] = useState(false), [drafts, setDrafts] = useState(expense.allocations), [reason, setReason] = useState(""), [message, setMessage] = useState("");
  const plans = useMemo(listMaintenancePlans, []), history = useMemo(listMaintenanceHistory, []), warnings = expenseLinkWarnings(expense);
  const update = (id: string, patch: Partial<ExpenseAllocation>) => setDrafts((current) => current.map((item) => item.id === id ? { ...item, ...patch } : item));
  function save() { if (!reason.trim()) { setMessage("Enter a reason for the linkage correction."); return; } const result = replaceExpenseAllocations(expense.id, drafts, reason); setMessage(result.ok ? "Expense links updated with correction history." : result.message); if (result.ok) setOpen(false); }
  function unlink() { if (!reason.trim()) { setMessage("Enter a reason before unlinking."); return; } const cleared = drafts.map((item) => ({ ...item, assetId: null, relatedAssetIds: [], maintenancePlanId: null, maintenanceHistoryId: null, taskId: null, completionId: null })); const result = replaceExpenseAllocations(expense.id, cleared, reason); setMessage(result.ok ? "Expense unlinked; amounts and prior link history were preserved." : result.message); if (result.ok) { setDrafts(cleared); setOpen(false); } }
  return <div className="expense-link-editor"><button type="button" onClick={() => setOpen((value) => !value)}><Link />Links</button>{open && <div className="expense-link-popover">
    {drafts.map((item) => <section key={item.id}><label>Primary asset<select value={item.assetId ?? ""} onChange={(event) => update(item.id, { assetId: event.target.value || null, maintenancePlanId: null, maintenanceHistoryId: null })}><option value="">General farm / unallocated</option>{assets.map((asset) => <option value={asset.id} key={asset.id}>{asset.name}{asset.archivedAt ? " (retired)" : ""}</option>)}</select></label>
      <label>Maintenance plan<select value={item.maintenancePlanId ?? ""} onChange={(event) => update(item.id, { maintenancePlanId: event.target.value || null, maintenanceHistoryId: null })}><option value="">No plan</option>{plans.filter((plan) => !item.assetId || plan.assetId === item.assetId).map((plan) => <option value={plan.id} key={plan.id}>{plan.title}</option>)}</select></label>
      <label>Maintenance history<select value={item.maintenanceHistoryId ?? ""} onChange={(event) => update(item.id, { maintenanceHistoryId: event.target.value || null })}><option value="">No completion</option>{history.filter((entry) => !item.maintenancePlanId || entry.planId === item.maintenancePlanId).map((entry) => <option value={entry.id} key={entry.id}>{entry.completedAt.slice(0, 10)} · {entry.notes || entry.id}</option>)}</select></label></section>)}
    <label>Reason<input value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Required for audit history" /></label>
    <div><button type="button" onClick={save}><Link />Save links</button><button type="button" onClick={unlink}><Link2Off />Unlink</button>{warnings.length > 0 && <button type="button" onClick={() => { const result = clearOrphanExpenseLinks(expense.id, reason || "Cleared unavailable references."); setMessage(result.ok ? "Unavailable references cleared." : result.message); }}><TriangleAlert />Repair {warnings.length}</button>}</div>
  </div>}{message && <small role="status">{message}</small>}</div>;
}
