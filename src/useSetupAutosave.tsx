import { useEffect, useRef, useState } from "react";
import { productionDataPlatform } from "./dataPlatformRuntime";

type Guard = { dirty: () => boolean; flush: () => Promise<boolean> };
const guards = new Set<Guard>();
let writeTail: Promise<unknown> = Promise.resolve();
let navigating = false;
let acceptedHash = "";
const dirty = () => [...guards].some(guard => guard.dirty());
async function navigate(href: string) {
  if (navigating) return;
  navigating = true;
  try { for (const guard of guards) if (!(await guard.flush())) return; window.location.href = href; }
  finally { navigating = false; }
}
function linkClick(event: MouseEvent) {
  const link = (event.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
  if (!link || event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || link.target || !dirty()) return;
  if (new URL(link.href).origin !== location.origin) return;
  event.preventDefault(); event.stopImmediatePropagation(); void navigate(link.href);
}
function hashChange(event: HashChangeEvent) {
  if (!dirty()) { acceptedHash = location.hash; return; }
  const target = location.href;
  event.stopImmediatePropagation(); history.replaceState(null, "", location.pathname + location.search + acceptedHash);
  void navigate(target);
}
function beforeUnload(event: BeforeUnloadEvent) { if (dirty()) { event.preventDefault(); event.returnValue = ""; } }
function register(guard: Guard) {
  if (!guards.size) { acceptedHash = location.hash; document.addEventListener("click", linkClick, true); window.addEventListener("hashchange", hashChange, true); window.addEventListener("beforeunload", beforeUnload); }
  guards.add(guard);
  return () => { guards.delete(guard); if (!guards.size) { document.removeEventListener("click", linkClick, true); window.removeEventListener("hashchange", hashChange, true); window.removeEventListener("beforeunload", beforeUnload); } };
}
export type SetupAutosave = { state: "idle" | "waiting" | "saving" | "saved" | "error"; error: string; flush: () => Promise<boolean>; retry: () => Promise<boolean> };
export function useSetupAutosave<T>(value: T, save: (value: T, previous: T) => Promise<void>, enabled = true, delay = 650): SetupAutosave {
  const [status, setStatus] = useState<{ state: SetupAutosave["state"]; error: string }>({ state: "idle", error: "" });
  const latest = useRef(value), acknowledged = useRef(value), observed = useRef(JSON.stringify(value));
  const version = useRef(0), completed = useRef(0), callback = useRef(save), timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const running = useRef<Promise<boolean> | null>(null), mounted = useRef(true);
  latest.current = value; callback.current = save;
  const publish = (state: SetupAutosave["state"], error = "") => { if (mounted.current) setStatus({ state, error }); };
  async function flush(): Promise<boolean> {
    clearTimeout(timer.current);
    if (running.current) return running.current;
    if (!enabled || completed.current === version.current) return true;
    const work = async () => {
      while (completed.current !== version.current) {
        const revision = version.current, snapshot = latest.current, previous = acknowledged.current;
        publish("saving");
        try {
          const queued = writeTail.then(async () => { await productionDataPlatform.retryWrites(); await callback.current(snapshot, previous); });
          writeTail = queued.catch(() => undefined); await queued;
          acknowledged.current = snapshot; completed.current = revision;
        } catch (error) { publish("error", error instanceof Error ? error.message : "Changes could not be saved."); return false; }
      }
      publish("saved"); return true;
    };
    running.current = work();
    try { return await running.current; } finally { running.current = null; }
  }
  const fingerprint = JSON.stringify(value);
  const flushRef = useRef(flush); flushRef.current = flush;
  useEffect(() => {
    const key = fingerprint;
    if (observed.current === key) return;
    observed.current = key;
    if (!enabled) { acknowledged.current = value; return; }
    version.current += 1; publish(running.current ? "saving" : "waiting");
    clearTimeout(timer.current); timer.current = setTimeout(() => void flushRef.current(), delay);
    return () => clearTimeout(timer.current);
  }, [fingerprint, enabled, delay]);
  useEffect(() => {
    mounted.current = true;
    const unregister = register({ dirty: () => enabled && completed.current !== version.current, flush: () => flushRef.current() });
    return () => { unregister(); clearTimeout(timer.current); mounted.current = false; };
  }, [enabled]);
  return { ...status, flush, retry: flush };
}
export function SetupSaveStatus({ autosave }: { autosave: SetupAutosave }) {
  return <div className="setup-autosave"><span role="status" aria-live="polite">{autosave.state === "idle" ? "Changes save automatically." : autosave.state === "waiting" ? "Changes waiting to save..." : autosave.state === "saving" ? "Saving..." : autosave.state === "saved" ? "Saved" : "Not saved. Your entries are still here."}</span>{autosave.state === "error" && <><p role="alert">{autosave.error}</p><button type="button" onClick={() => void autosave.retry()}>Retry save</button></>}</div>;
}
export function changedFields<T extends object>(value: T, previous: T): Partial<T> {
  return Object.fromEntries(Object.entries(value).filter(([key, item]) => JSON.stringify(item) !== JSON.stringify(previous[key as keyof T]))) as Partial<T>;
}
