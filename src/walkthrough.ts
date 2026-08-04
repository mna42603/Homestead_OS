export const WALKTHROUGH_STORAGE_KEY = "homestead.walkthrough.v1";
export const WALKTHROUGH_SCHEMA_VERSION = 1;

export type WalkthroughStep = { id: string; title: string; body: string; anchor: string };
export type WalkthroughRelease = { id: string; version: string; meaningful: true; title: string; steps: readonly WalkthroughStep[] };
export type WalkthroughState = { version: number; completedReleaseIds: string[]; progress: { releaseId: string; step: number } | null };

export const walkthroughReleases: readonly WalkthroughRelease[] = [{
  id: "2026-08-create-and-feedback",
  version: "2026.8",
  meaningful: true,
  title: "What’s new in Homestead OS",
  steps: [
    { id: "create", title: "Create the right record", body: "Use Create on Overview, then choose a Task for work to finish or a Calendar event for something scheduled to happen.", anchor: "[data-walkthrough-anchor=overview-create]" },
    { id: "task", title: "Tasks are for work", body: "Create task is the direct route when you already know work needs to be completed. Start with a title; Today is shown as the default date.", anchor: "[data-walkthrough-anchor=create-task]" },
    { id: "event", title: "Events are for schedules", body: "Create event is the direct Calendar route for appointments and other scheduled happenings. Add a title and date, then choose all-day or a time.", anchor: "[data-walkthrough-anchor=create-event]" },
    { id: "feedback", title: "Feedback stays separate", body: "Send feedback shares your experience with the product team. It does not create a task or calendar event in your homestead.", anchor: "[data-walkthrough-anchor=send-feedback]" },
  ],
}];

const fallback = (): WalkthroughState => ({ version: WALKTHROUGH_SCHEMA_VERSION, completedReleaseIds: [], progress: null });
export function loadWalkthroughState(storage: Pick<Storage, "getItem"> = localStorage): WalkthroughState {
  try {
    const value = JSON.parse(storage.getItem(WALKTHROUGH_STORAGE_KEY) || "null") as Partial<WalkthroughState> | null;
    if (value?.version === WALKTHROUGH_SCHEMA_VERSION && Array.isArray(value.completedReleaseIds)) {
      const progress = value.progress && typeof value.progress.releaseId === "string" && Number.isInteger(value.progress.step) ? value.progress : null;
      return { version: WALKTHROUGH_SCHEMA_VERSION, completedReleaseIds: [...new Set(value.completedReleaseIds.filter((id): id is string => typeof id === "string"))], progress };
    }
  } catch { /* Interrupted local state must not block ordinary work. */ }
  return fallback();
}
export function saveWalkthroughState(state: WalkthroughState, storage: Pick<Storage, "setItem"> = localStorage) { storage.setItem(WALKTHROUGH_STORAGE_KEY, JSON.stringify(state)); return state; }
export function nextWalkthroughRelease(state = loadWalkthroughState()) { return walkthroughReleases.find((release) => release.meaningful && !state.completedReleaseIds.includes(release.id)) ?? null; }
export function latestWalkthroughRelease() { return walkthroughReleases.at(-1) ?? null; }
export function walkthroughStepFor(release: WalkthroughRelease, state = loadWalkthroughState()) { return state.progress?.releaseId === release.id ? Math.min(Math.max(state.progress.step, 0), release.steps.length - 1) : 0; }
export function saveWalkthroughProgress(release: WalkthroughRelease, step: number, storage: Pick<Storage, "getItem" | "setItem"> = localStorage) { const state = loadWalkthroughState(storage); return saveWalkthroughState({ ...state, progress: { releaseId: release.id, step: Math.min(Math.max(step, 0), release.steps.length - 1) } }, storage); }
export function completeWalkthroughRelease(release: WalkthroughRelease, storage: Pick<Storage, "getItem" | "setItem"> = localStorage) { const state = loadWalkthroughState(storage); return saveWalkthroughState({ ...state, completedReleaseIds: [...new Set([...state.completedReleaseIds, release.id])], progress: state.progress?.releaseId === release.id ? null : state.progress }, storage); }