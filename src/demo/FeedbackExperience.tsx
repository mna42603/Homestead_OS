import { useCallback, useEffect, useMemo, useState, type FormEvent, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { AlertTriangle, CheckCircle2, Crosshair, Download, ImagePlus, MessageSquarePlus, X } from "lucide-react";
import { AccessibleDialog } from "../components/AccessibleDialog";
import {
  blankFeedbackReport,
  buildFeedbackPayload,
  downloadFeedbackPayload,
  prepareFeedbackScreenshot,
  submitDemoFeedback,
  type FeedbackPayload,
  type FeedbackReportInput,
  type FeedbackScreenshot,
} from "./feedbackClient";
import type { DemoStorageRuntime } from "./demoStorage";
import {
  closestFeedbackTarget,
  listFeedbackTargets,
  type FeedbackTargetCandidate,
  type FeedbackTargetType,
} from "./feedbackTargets";

type Stage = "closed" | "intro" | "targets" | "form" | "preview" | "success" | "failure";

const groupOrder: FeedbackTargetType[] = ["page", "section", "tab", "record", "field", "action", "modal", "status", "message"];
const contextCollected = [
  "Page, route, selected target ID, safe label, and optional demo record ID",
  "Application/demo/build/schema/seed versions and enabled demo capabilities",
  "Browser, operating-system family, device class, viewport, touch, locale, and time zone",
  "Color scheme, reduced-motion/contrast preferences, connectivity, and approximate storage availability",
];
const contextNotCollected = [
  "Passwords, cookies, access tokens, environment variables, or authorization headers",
  "Full localStorage, IndexedDB, form values, navigation history, clipboard, camera, microphone, or location",
  "Animals, tasks, receipts, profiles, or other browser-local records unrelated to the selected target",
  "Screenshots unless you explicitly choose and preview one",
];

export function FeedbackExperience({ storage }: { storage: DemoStorageRuntime }) {
  const [stage, setStage] = useState<Stage>("closed");
  const [selecting, setSelecting] = useState(false);
  const [selectionMessage, setSelectionMessage] = useState("");
  const [candidates, setCandidates] = useState<FeedbackTargetCandidate[]>([]);
  const [target, setTarget] = useState<FeedbackTargetCandidate | null>(null);
  const [report, setReport] = useState<FeedbackReportInput>(blankFeedbackReport);
  const [screenshot, setScreenshot] = useState<FeedbackScreenshot | null>(null);
  const [screenshotError, setScreenshotError] = useState("");
  const [payload, setPayload] = useState<FeedbackPayload | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [receipt, setReceipt] = useState<{ feedbackId: string; receivedAt: string } | null>(null);
  const [failure, setFailure] = useState("");

  const close = useCallback(() => {
    setStage("closed");
    setSelecting(false);
    setSelectionMessage("");
    document.querySelectorAll(".feedback-target-hover").forEach((item) => item.classList.remove("feedback-target-hover"));
  }, []);

  const refreshTargets = useCallback(() => {
    const next = listFeedbackTargets();
    setCandidates(next);
    return next;
  }, []);

  const open = () => {
    setReport(blankFeedbackReport());
    setScreenshot(null);
    setScreenshotError("");
    setPayload(null);
    setConfirmed(false);
    setReceipt(null);
    setFailure("");
    refreshTargets();
    setStage("intro");
  };

  const chooseTarget = useCallback((candidate: FeedbackTargetCandidate) => {
    document.querySelectorAll(".feedback-target-hover").forEach((item) => item.classList.remove("feedback-target-hover"));
    setTarget(candidate);
    setSelecting(false);
    setSelectionMessage("");
    setStage("form");
  }, []);

  useEffect(() => {
    if (!selecting) return;
    let highlighted: HTMLElement | null = null;
    const clear = () => {
      highlighted?.classList.remove("feedback-target-hover");
      highlighted = null;
    };
    const point = (event: PointerEvent) => {
      if (event.target instanceof Element && event.target.closest(".feedback-selection-toolbar")) return;
      const candidate = closestFeedbackTarget(event.target);
      if (candidate?.element === highlighted) return;
      clear();
      if (candidate) {
        highlighted = candidate.element;
        highlighted.classList.add("feedback-target-hover");
        setSelectionMessage("Select " + candidate.label);
      } else {
        setSelectionMessage("That element has no registered feedback target. Choose a highlighted area or use the target list.");
      }
    };
    const select = (event: MouseEvent) => {
      if (event.target instanceof Element && event.target.closest(".feedback-selection-toolbar")) return;
      const candidate = closestFeedbackTarget(event.target);
      if (!candidate) return;
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      chooseTarget(candidate);
    };
    const key = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        clear();
        setSelecting(false);
        setStage("targets");
      }
    };
    document.addEventListener("pointerover", point, true);
    document.addEventListener("click", select, true);
    document.addEventListener("keydown", key, true);
    return () => {
      clear();
      document.removeEventListener("pointerover", point, true);
      document.removeEventListener("click", select, true);
      document.removeEventListener("keydown", key, true);
    };
  }, [chooseTarget, selecting]);

  const grouped = useMemo(() => groupOrder.map((type) => ({
    type,
    items: candidates.filter((candidate) => candidate.type === type),
  })).filter((group) => group.items.length), [candidates]);

  const targetListKeys = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>("button[data-target-choice]")];
    if (!buttons.length) return;
    event.preventDefault();
    const current = Math.max(0, buttons.indexOf(document.activeElement as HTMLButtonElement));
    const next = event.key === "Home" ? 0
      : event.key === "End" ? buttons.length - 1
      : event.key === "ArrowDown" ? (current + 1) % buttons.length
      : (current - 1 + buttons.length) % buttons.length;
    buttons[next].focus();
  };

  const update = <K extends keyof FeedbackReportInput>(key: K, value: FeedbackReportInput[K]) =>
    setReport((current) => ({ ...current, [key]: value }));

  const preparePreview = async (event: FormEvent) => {
    event.preventDefault();
    if (!target) {
      setStage("targets");
      return;
    }
    const next = await buildFeedbackPayload(storage, target, report, screenshot);
    setPayload(next);
    setConfirmed(false);
    setStage("preview");
  };

  const selectScreenshot = async (file: File | undefined) => {
    setScreenshotError("");
    setScreenshot(null);
    if (!file) return;
    try {
      setScreenshot(await prepareFeedbackScreenshot(file));
    } catch (error) {
      setScreenshotError(error instanceof Error ? error.message : "Could not prepare this screenshot.");
    }
  };

  const submit = async () => {
    if (!payload || !confirmed) return;
    setSubmitting(true);
    const result = await submitDemoFeedback(payload);
    setSubmitting(false);
    if (result.ok) {
      setReceipt(result);
      setStage("success");
    } else {
      setFailure(result.reason);
      setStage("failure");
    }
  };

  return <>
    <div className="demo-feedback-slot"><button type="button" className="demo-feedback-button" onClick={open} data-feedback-id="demo.feedback.open" data-feedback-type="action" data-walkthrough-anchor="send-feedback">
      <MessageSquarePlus aria-hidden="true" /> <span>Send feedback</span>
    </button></div>

    {selecting && <aside className="feedback-selection-toolbar" role="status" aria-live="polite" data-feedback-id="demo.feedback.selection" data-feedback-type="status" data-feedback-label="Feedback target selection">
      <Crosshair aria-hidden="true" />
      <div><strong>Choose the area with the problem</strong><span>{selectionMessage || "Move over a highlighted area, then click or tap. Escape cancels."}</span></div>
      <button type="button" onClick={() => { setSelecting(false); refreshTargets(); setStage("targets"); }}>Use target list</button>
      <button type="button" aria-label="Cancel target selection" onClick={close}><X /></button>
    </aside>}

    {stage === "intro" && <AccessibleDialog titleId="feedback-intro-title" onClose={close}>
      <p className="eyebrow">PRIVATE PREVIEW FEEDBACK</p>
      <h1 id="feedback-intro-title">Tell us exactly where something needs work</h1>
      <p>You choose a registered page element, describe the problem, preview every field, and explicitly confirm before anything is sent.</p>
      <div className="feedback-privacy-grid">
        <section><h2>Attached automatically</h2><ul>{contextCollected.map((item) => <li key={item}>{item}</li>)}</ul></section>
        <section><h2>Never attached automatically</h2><ul>{contextNotCollected.map((item) => <li key={item}>{item}</li>)}</ul></section>
      </div>
      <div className="demo-modal-actions">
        <button type="button" className="secondary-button" onClick={close}>Cancel</button>
        <button type="button" className="secondary-button" onClick={() => { refreshTargets(); setStage("targets"); }}>Choose from accessible list</button>
        <button type="button" className="primary-button" onClick={() => { refreshTargets(); setStage("closed"); setSelecting(true); }}><Crosshair /> Point to an area</button>
      </div>
    </AccessibleDialog>}

    {stage === "targets" && <AccessibleDialog titleId="feedback-target-title" onClose={close}>
      <p className="eyebrow">SELECT FEEDBACK TARGET</p>
      <h1 id="feedback-target-title">Choose the page area, control, or record</h1>
      <p>Use Tab or the arrow keys to move through registered targets. Selecting an item here never activates the underlying control.</p>
      <div className="feedback-target-list" onKeyDown={targetListKeys}>
        {grouped.map((group) => <section key={group.type}><h2>{group.type}</h2>{group.items.map((candidate) =>
          <button type="button" data-target-choice key={candidate.key} onClick={() => chooseTarget(candidate)}>
            <strong>{candidate.label}</strong><span>{candidate.id}{candidate.demoRecordId ? " · record " + candidate.demoRecordId : ""}</span>
          </button>)}</section>)}
        {!candidates.length && <p role="alert">No registered target is available on this page. Cancel and report the page root after reloading.</p>}
      </div>
      <div className="demo-modal-actions"><button type="button" className="secondary-button" onClick={close}>Cancel</button><button type="button" onClick={() => { setStage("closed"); setSelecting(true); }}><Crosshair /> Point to an area</button></div>
    </AccessibleDialog>}

    {stage === "form" && target && <AccessibleDialog titleId="feedback-form-title" onClose={close}>
      <p className="eyebrow">FEEDBACK DETAILS</p>
      <h1 id="feedback-form-title">What happened at {target.label}?</h1>
      <div className="feedback-selected-target"><span><strong>{target.label}</strong><small>{target.pageTitle} · {target.id}{target.demoRecordId ? " · " + target.demoRecordId : ""}</small></span><button type="button" onClick={() => { refreshTargets(); setStage("targets"); }}>Change</button></div>
      <form className="feedback-form" onSubmit={(event) => void preparePreview(event)}>
        <label>What were you trying to do?<textarea required maxLength={1000} value={report.goal} onChange={(event) => update("goal", event.target.value)} /></label>
        <label>What did you expect?<textarea required maxLength={1000} value={report.expected} onChange={(event) => update("expected", event.target.value)} /></label>
        <label>What happened instead?<textarea required maxLength={1000} value={report.actual} onChange={(event) => update("actual", event.target.value)} /></label>
        <label>Comments or suggested improvement<textarea maxLength={2000} value={report.comment} onChange={(event) => update("comment", event.target.value)} /></label>
        <div className="feedback-form-row">
          <label>Category<select value={report.category} onChange={(event) => update("category", event.target.value as FeedbackReportInput["category"])}><option value="not-working">Not working</option><option value="confusing">Confusing</option><option value="missing">Missing</option><option value="suggestion">Suggestion</option><option value="accessibility">Accessibility</option><option value="other">Other</option></select></label>
          <label>Severity<select value={report.severity} onChange={(event) => update("severity", event.target.value as FeedbackReportInput["severity"])}><option value="minor">Minor</option><option value="moderate">Moderate</option><option value="major">Major</option><option value="blocked">Blocked me</option></select></label>
        </div>
        <fieldset className="feedback-contact"><legend>Optional reply details</legend><p>These are stored only when you enter them and are not published automatically.</p><div className="feedback-form-row"><label>Name<input maxLength={120} value={report.replyName} onChange={(event) => update("replyName", event.target.value)} /></label><label>Email or other reply address<input maxLength={254} value={report.replyAddress} onChange={(event) => update("replyAddress", event.target.value)} /></label></div></fieldset>
        <fieldset className="feedback-screenshot"><legend>Optional screenshot</legend><p>Select one image only. It is resized, re-encoded to remove metadata, shown below, and never required.</p><label className="secondary-button"><ImagePlus /> Choose image<input type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => void selectScreenshot(event.target.files?.[0])} /></label>{screenshotError && <p className="form-error" role="alert">{screenshotError}</p>}{screenshot && <div className="feedback-image-preview"><img src={screenshot.dataUrl} alt="Selected feedback screenshot preview" /><span>{screenshot.width} × {screenshot.height} · {Math.ceil(screenshot.byteCount / 1024)} KB</span><button type="button" onClick={() => setScreenshot(null)}>Remove</button></div>}</fieldset>
        <div className="demo-modal-actions"><button type="button" className="secondary-button" onClick={close}>Cancel</button><button type="submit" className="primary-button">Preview feedback</button></div>
      </form>
    </AccessibleDialog>}

    {stage === "preview" && payload && <AccessibleDialog titleId="feedback-preview-title" onClose={close}>
      <p className="eyebrow">REVIEW BEFORE SENDING</p>
      <h1 id="feedback-preview-title">Confirm the complete feedback package</h1>
      <section className="feedback-preview"><h2>Selected target</h2><p><strong>{payload.target.label}</strong><br />{payload.target.pageTitle} · {payload.target.id}</p><h2>Your report</h2><dl><dt>Goal</dt><dd>{payload.report.goal}</dd><dt>Expected</dt><dd>{payload.report.expected}</dd><dt>Actual</dt><dd>{payload.report.actual}</dd><dt>Category / severity</dt><dd>{payload.report.category} / {payload.report.severity}</dd></dl><h2>Automatic context</h2><p>{payload.runtime.applicationVersion} · {payload.runtime.buildId} · {payload.runtime.browser.name} {payload.runtime.browser.version} · {payload.runtime.device.class} {payload.runtime.device.viewportWidth}×{payload.runtime.device.viewportHeight}</p>{payload.evidence.screenshot && <><h2>Screenshot</h2><img src={payload.evidence.screenshot.dataUrl} alt="Screenshot that will be submitted" /></>}</section>
      <label className="feedback-confirm"><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} /> I reviewed this report and explicitly approve sending these fields and selected evidence to the private Homestead OS feedback inbox.</label>
      <div className="demo-modal-actions"><button type="button" className="secondary-button" onClick={() => setStage("form")}>Back</button><button type="button" className="secondary-button" onClick={() => downloadFeedbackPayload(payload)}><Download /> Download instead</button><button type="button" className="primary-button" disabled={!confirmed || submitting} onClick={() => void submit()}>{submitting ? "Sending…" : "Send confirmed feedback"}</button></div>
    </AccessibleDialog>}

    {stage === "success" && receipt && <AccessibleDialog titleId="feedback-success-title" onClose={close}>
      <CheckCircle2 className="feedback-result-icon success" aria-hidden="true" /><h1 id="feedback-success-title">Feedback received</h1><p>Your private feedback ID is <strong>{receipt.feedbackId}</strong>.</p><p>Only the report you reviewed was stored. Your browser-local operational records were not uploaded.</p><div className="demo-modal-actions"><button type="button" className="primary-button" onClick={close}>Done</button></div>
    </AccessibleDialog>}

    {stage === "failure" && payload && <AccessibleDialog titleId="feedback-failure-title" onClose={close}>
      <AlertTriangle className="feedback-result-icon" aria-hidden="true" /><h1 id="feedback-failure-title">Feedback was not uploaded</h1><p>{failure}</p><p>Download the enriched report to keep it or share it manually with the owner.</p><div className="demo-modal-actions"><button type="button" className="secondary-button" onClick={close}>Close</button><button type="button" className="primary-button" onClick={() => downloadFeedbackPayload(payload)}><Download /> Download feedback file</button></div>
    </AccessibleDialog>}
  </>;
}
