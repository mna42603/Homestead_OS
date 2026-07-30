import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const stylesheet = readFileSync(new URL("./garden.css", import.meta.url), "utf8");

describe("Garden primary route mobile typography contract", () => {
  it("keeps climate, panel context, and empty-state guidance readable on phones", () => {
    expect(stylesheet).toContain(".garden-page .climate-strip b{font-size:16px;line-height:1.35}");
    expect(stylesheet).toContain(".garden-page .climate-strip small,.garden-page .climate-strip label,.garden-page .garden-panel-head p,.garden-page .area-list small,.garden-page .garden-empty p{font-size:15px;line-height:1.45}");
  });
});
