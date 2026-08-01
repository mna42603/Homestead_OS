import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const stylesheet = readFileSync(new URL("./styles.css", import.meta.url), "utf8").replace(/\r\n/g, "\n");

describe("shell layout containment", () => {
  it("assigns sticky sizing only to the explicit shell header", () => {
    expect(stylesheet).toContain(".app-shell-header");
    expect(stylesheet).toContain("position:sticky");
    expect(stylesheet).not.toMatch(/(^|[;}])header\{height:72px/);
    expect(stylesheet).not.toMatch(/(^|[;}])main\{margin-left:/);
  });
});