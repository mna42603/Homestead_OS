import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const stylesheet = readFileSync(new URL("./gardenFormHelp.css", import.meta.url), "utf8");

describe("Garden creation mobile typography", () => {
  it("keeps the creation workflow's instructions, choices, field headings, and helpers readable", () => {
    expect(stylesheet).toContain(".garden-page .garden-modal .form-section-title p,.garden-page .garden-modal .section-help>b,.garden-page .garden-modal .garden-field .field-heading,.garden-page .garden-modal .garden-field>small,.garden-page .garden-modal .measurement-input span,.garden-page .garden-modal .calculation-card b,.garden-page .garden-modal .calculation-values,.garden-page .garden-modal .advanced-fields>p{font-size:15px;line-height:1.45}");
    expect(stylesheet).toContain(".garden-page .garden-modal .choice-select{min-height:78px;font-size:15px;line-height:1.35}");
    expect(stylesheet).toContain(".garden-page .garden-modal .garden-field>input,.garden-page .garden-modal .garden-field>select,.garden-page .garden-modal .garden-field>textarea{font-size:16px;line-height:1.35}");
  });
});
