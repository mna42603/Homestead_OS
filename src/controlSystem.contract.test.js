import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const styles = readFileSync(new URL("./styles.css", import.meta.url), "utf8");

describe("shared control stylesheet", () => {
  it("keeps warning, focus, target, form, and action contracts in the shared stylesheet", () => {
    expect(styles).toContain("--control-warning");
    expect(styles).toContain(".control-warning");
    expect(styles).toContain(".control:focus-visible");
    expect(styles).toContain("--control-height:44px");
    expect(styles).toContain(":where(input:not([type=\"checkbox\"])");
    expect(styles).toContain(".modal-actions>button");
  });
});