import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const stylesheet = readFileSync(new URL("./gardenInfoCards.css", import.meta.url), "utf8");

describe("garden planner mobile typography", () => {
  it("keeps calculated guidance, planner labels, and follow-on status copy at the phone readability floor", () => {
    expect(stylesheet).toContain(".garden-page .calculation-card b,.garden-page .calculation-card .calculation-values,.garden-page .planner-fields label>.field-heading>span:first-child,.garden-page .planner-check>span>.field-heading>span:first-child,.garden-page .timeline-controls label>.field-heading,.garden-page .follow-on-fields label>.field-heading,.garden-page .plan-warnings .plan-warnings-intro,.garden-page .follow-on-delay-input span{font-size:15px;line-height:1.45}");
  });
});
