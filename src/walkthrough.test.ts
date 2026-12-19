import { describe, expect, it } from "vitest";
import { completeWalkthroughRelease, loadWalkthroughState, nextWalkthroughRelease, saveWalkthroughProgress, walkthroughReleases, walkthroughStepFor, WALKTHROUGH_STORAGE_KEY } from "./walkthrough";

function memory() {
  const values = new Map<string, string>();
  return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value) };
}

describe("versioned local walkthrough state", () => {
  it("shows only a meaningful unseen release and never repeats it after skip or completion", () => {
    const storage = memory();
    const release = walkthroughReleases[0]!;
    expect(nextWalkthroughRelease(loadWalkthroughState(storage))).toBe(release);
    completeWalkthroughRelease(release, storage);
    expect(nextWalkthroughRelease(loadWalkthroughState(storage))).toBeNull();
  });

  it("persists bounded progress for refresh or restart and clears it after completion", () => {
    const storage = memory();
    const release = walkthroughReleases[0]!;
    saveWalkthroughProgress(release, 99, storage);
    expect(walkthroughStepFor(release, loadWalkthroughState(storage))).toBe(release.steps.length - 1);
    completeWalkthroughRelease(release, storage);
    expect(loadWalkthroughState(storage).progress).toBeNull();
  });

  it("falls back safely when interrupted local state is unreadable", () => {
    const storage = memory();
    storage.setItem(WALKTHROUGH_STORAGE_KEY, "not-json");
    expect(loadWalkthroughState(storage)).toEqual({ version: 1, completedReleaseIds: [], progress: null });
  });
});