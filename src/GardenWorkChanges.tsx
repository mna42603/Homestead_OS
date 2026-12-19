import { useState } from "react";
import { addDateOnlyDays } from "./gardenTiming";
import type { GardenPlan } from "./gardenRecords";
import { applyGardenWorkChange, previewGardenPlanRecalculation, type RecalculationPreview, type StageProposal } from "./gardenRecalculation";

export function GardenWorkChanges({ plan, onSaved }: { plan: GardenPlan; onSaved: (plan: GardenPlan) => void }) {
  const [days, setDays] = useState(7), [reason, setReason] = useState("");
  const [review, setReview] = useState<{ preview: RecalculationPreview; proposals: StageProposal[]; cancel: boolean } | null>(null);
  const [includeManualDates, setIncludeManualDates] = useState(false);
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  function preview(cancel: boolean) {
    if (!reason.trim()) { setError("Enter why the plan is changing."); return; }
    if (!Number.isInteger(days) || Math.abs(days) > 3650) { setError("Use a whole number of days between -3650 and 3650."); return; }
    const proposals = plan.stages.map(stage => ({ ...stage, enabled: cancel ? false : stage.enabled, selectedDate: !cancel && stage.selectedDate ? addDateOnlyDays(stage.selectedDate, days) : stage.selectedDate }));
    setReview({ preview: previewGardenPlanRecalculation(plan, proposals, reason.trim(), undefined, cancel || includeManualDates), proposals, cancel }); setError("");
  }
  async function apply() {
    if (!review) return;
    setBusy(true); setError("");
    try { onSaved(await applyGardenWorkChange(review.preview, review.proposals, review.cancel)); setReview(null); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "The plan could not be changed."); }
    finally { setBusy(false); }
  }
  return <section aria-label="Change committed garden work" className="garden-work-changes">
    <h4>Change committed work</h4><p>Preview the effect on Tasks and Calendar. Actual dates and completed work are preserved. Manually selected plan, Task, and Calendar dates stay fixed unless you include them below.</p>
    <label>Move unfinished stages by days<input type="number" value={days} onChange={event => { setDays(Number(event.target.value)); setReview(null); }} /></label>
    <label>Reason<input value={reason} onChange={event => { setReason(event.target.value); setReview(null); }} /></label>
    <label><input type="checkbox" checked={includeManualDates} onChange={event => { setIncludeManualDates(event.target.checked); setReview(null); }} />Include manually selected future dates</label>
    <div className="planner-actions"><button disabled={busy} onClick={() => preview(false)}>Preview reschedule</button><button disabled={busy} onClick={() => preview(true)}>Preview cancellation</button></div>
    {review && <div><h4>{review.cancel ? "Cancellation preview" : "Reschedule preview"}</h4><ul>{review.preview.changes.map(change => <li key={change.stageId}>{plan.stages.find(stage => stage.stageId === change.stageId)?.label}: {change.locked ? `Preserved — ${change.reason}` : change.action === "archive" ? "Archive unfinished work" : `${change.from ?? "No date"} → ${change.to ?? "No date"}`}</li>)}</ul>
      {review.preview.changes.length === 0 && <p>No linked stage changes.</p>}
      <button disabled={busy} onClick={() => void apply()}>{busy ? "Saving…" : review.cancel ? "Confirm cancellation" : "Apply reschedule"}</button><button disabled={busy} onClick={() => setReview(null)}>Keep current plan</button></div>}
    {error && <p role="alert">{error}</p>}
  </section>;
}
