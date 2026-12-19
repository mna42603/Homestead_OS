import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, ArrowRight, Sparkles, X } from "lucide-react";
import { useModalSurface } from "./components/AccessibleDialog";
import { completeWalkthroughRelease, saveWalkthroughProgress, walkthroughStepFor, type WalkthroughRelease } from "./walkthrough";
import "./walkthrough.css";

type Props = { release: WalkthroughRelease | null; onFinish: () => void };
export function Walkthrough({ release, onFinish }: Props) {
  const dialogRef = useRef<HTMLElement>(null);
  const [step, setStep] = useState(0);
  useEffect(() => { if (release) setStep(walkthroughStepFor(release)); }, [release]);
  const finish = () => { if (release) completeWalkthroughRelease(release); onFinish(); };
  useModalSurface(Boolean(release), finish, dialogRef);
  if (!release) return null;
  const current = release.steps[step]!;
  const anchorAvailable = typeof document !== "undefined" && Boolean(document.querySelector(current.anchor));
  const go = (next: number) => { saveWalkthroughProgress(release, next); setStep(next); };
  return createPortal(<div className="modal-backdrop walkthrough-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) finish(); }}>
    <section ref={dialogRef} className="modal walkthrough-card" tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="walkthrough-title" onMouseDown={(event) => event.stopPropagation()}>
      <button type="button" className="modal-close" aria-label="Close What’s New" onClick={finish}><X /></button>
      <span className="eyebrow"><Sparkles /> What’s New · {release.version}</span>
      <p className="walkthrough-progress">{step + 1} of {release.steps.length}</p>
      <h2 id="walkthrough-title">{current.title}</h2>
      <p>{current.body}</p>
      {!anchorAvailable && <p className="walkthrough-fallback" role="status">This control is not available in the current view. You can replay this guide from Updates & support when it is available.</p>}
      <div className="modal-actions walkthrough-actions">
        <button type="button" onClick={finish}>Skip</button>
        {step > 0 && <button type="button" onClick={() => go(step - 1)}><ArrowLeft />Back</button>}
        {step < release.steps.length - 1 ? <button type="button" data-process-action className="primary" onClick={() => go(step + 1)}>Next<ArrowRight /></button> : <button type="button" data-process-action className="primary" onClick={finish}>Done</button>}
      </div>
    </section>
  </div>, document.body);
}