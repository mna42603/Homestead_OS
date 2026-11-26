import { useEffect, useMemo, useRef, useState } from "react";
import { Link, Link2Off, TriangleAlert, X } from "lucide-react";
import type { ExpenseAllocation, ExpenseTransaction, FarmAsset } from "./assetStorage";
import { clearOrphanExpenseLinks, expenseLinkWarnings, replaceExpenseAllocations } from "./financialAssetLinks";
import { listMaintenanceHistory, listMaintenancePlans } from "./maintenanceStorage";

export function ExpenseLinkEditor({ expense, assets }: { expense: ExpenseTransaction; assets: FarmAsset[] }) {
  const [open, setOpen] = useState(false), [drafts, setDrafts] = useState(expense.allocations), [reason, setReason] = useState(""), [message, setMessage] = useState("");
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const plans = useMemo(() => open ? listMaintenancePlans() : [], [open]);
  const history = useMemo(() => open ? listMaintenanceHistory() : [], [open]);
  const warnings = useMemo(() => open ? expenseLinkWarnings(expense) : [], [open, expense]);
  const update = (id: string, patch: Partial<ExpenseAllocation>) => setDrafts((current) => current.map((item) => item.id === id ? { ...item, ...patch } : item));
  const close = () => setOpen(false);

  useEffect(() => {
    if (!open) return;
    dialogRef.current?.querySelector<HTMLElement>('[aria-label="Close expense link editor"]')?.focus();
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        close();
      }
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("keydown", closeOnEscape);
      triggerRef.current?.focus();
    };
  }, [open]);

  function save() { if (!reason.trim()) { setMessage("Enter a reason for the linkage correction."); return; } const result = replaceExpenseAllocations(expense.id, drafts, reason); setMessage(result.ok ? "Expense links updated with correction history." : result.message); if (result.ok) setOpen(false); }
  function unlink() { if (!reason.trim()) { setMessage("Enter a reason before unlinking."); return; } const cleared = drafts.map((item) => ({ ...item, assetId: null, relatedAssetIds: [], maintenancePlanId: null, maintenanceHistoryId: null, taskId: null, completionId: null })); const result = replaceExpenseAllocations(expense.id, cleared, reason); setMessage(result.ok ? "Expense unlinked; amounts and prior link history were preserved." : result.message); if (result.ok) { setDrafts(cleared); setOpen(false); } }
  return <div className="expense-link-editor"><button ref={triggerRef} type="button" aria-expanded={open} aria-controls={`expense-link-editor-${expense.id}`} onClick={() => setOpen((value) => !value)}><Link />Links</button>{open && <div ref={dialogRef} id={`expense-link-editor-${expense.id}`} className="expense-link-popover" role="dialog" aria-label="Edit expense links">
    <button className="expense-link-close" type="button" aria-label="Close expense link editor" onClick={close}><X /></button>
    {drafts.map((item) => <section key={item.id}><label>Primary asset<select value={item.assetId ?? ""} onChange={(event) => update(item.id, { assetId: event.target.value || null, maintenancePlanId: null, maintenanceHistoryId: null })}><option value="">General farm / unallocated</option>{assets.map((asset) => <option value={asset.id} key={asset.id}>{asset.name}{asset.archivedAt ? " (retired)" : ""}</option>)}</select></label>
      <label>Maintenance plan<select value={item.maintenancePlanId ?? ""} onChange={(event) => update(item.id, { maintenancePlanId: event.target.value || null, maintenanceHistoryId: null })}><option value="">No plan</option>{plans.filter((plan) => !item.assetId || plan.assetId === item.assetId).map((plan) => <option value={plan.id} key={plan.id}>{plan.title}</option>)}</select></label>
      <label>Maintenance history<select value={item.maintenanceHistoryId ?? ""} onChange={(event) => update(item.id, { maintenanceHistoryId: event.target.value || null })}><option value="">No completion</option>{history.filter((entry) => !item.maintenancePlanId || entry.planId === item.maintenancePlanId).map((entry) => <option value={entry.id} key={entry.id}>{entry.completedAt.slice(0, 10)} · {entry.notes || entry.id}</option>)}</select></label></section>)}
    <label>Reason<input value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Required for audit history" /></label>
    <div><button type="button" onClick={save}><Link />Save links</button><button type="button" onClick={unlink}><Link2Off />Unlink</button>{warnings.length > 0 && <button type="button" onClick={() => { const result = clearOrphanExpenseLinks(expense.id, reason || "Cleared unavailable references."); setMessage(result.ok ? "Unavailable references cleared." : result.message); }}><TriangleAlert />Repair {warnings.length}</button>}</div>
  </div>}{message && <small role="status">{message}</small>}</div>;
}
