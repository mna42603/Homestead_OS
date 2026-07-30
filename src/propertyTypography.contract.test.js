import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const stylesheet = readFileSync(new URL("./property.css", import.meta.url), "utf8");

describe("Property mobile typography contract", () => {
  it("keeps summary, operational context, and empty-state guidance readable on phones", () => {
    expect(stylesheet).toContain(".property-page .property-stats small,.property-page .property-panel-head p,.property-page .property-empty,.property-page .equipment-list small,.property-page .expense-history small{font-size:15px;line-height:1.45}");
  });
});
