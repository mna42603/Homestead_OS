import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const dialog = readFileSync(new URL("./WalkthroughDialog.tsx", import.meta.url), "utf8");

describe("What’s New dialog contract", () => {
  it("uses the shared modal lifecycle and provides short replayable controls", () => {
    expect(dialog).toContain("useModalSurface(Boolean(release), finish, dialogRef)");
    expect(dialog).toContain('role="dialog"');
    expect(dialog).toContain(">Skip<");
    expect(dialog).toContain(">Back<");
    expect(dialog).toContain(">Next<");
    expect(dialog).toContain(">Done<");
    expect(dialog).toContain("walkthrough-fallback");
  });
});