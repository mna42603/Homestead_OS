import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const stylesheet = readFileSync(new URL("./shellLayout.css", import.meta.url), "utf8");

describe("shell layout containment", () => {
  it("assigns sticky sizing only to the explicit shell header", () => {
    expect(stylesheet).toContain(".app-shell-header");
    expect(stylesheet).toContain("position: sticky");
    expect(stylesheet).toContain(".shell :where(header:not(.app-shell-header))");
    expect(stylesheet).toContain("position: static");
  });
});
