import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const stylesheet = readFileSync(new URL("./property.css", import.meta.url), "utf8");

describe("Property mobile typography contract", () => {
  it("keeps summary, operational context, and empty-state guidance readable on phones", () => {
    expect(stylesheet).toContain(".property-page .property-stats small,.property-page .property-panel-head p,.property-page .property-empty,.property-page .equipment-list small,.property-page .expense-history small{font-size:15px;line-height:1.45}");
    expect(stylesheet).toContain(".property-page .expense-fields label,.property-page .allocation-editor label,.property-page .accounting-export .export-controls label{font-size:15px;line-height:1.35}");
    expect(stylesheet).toContain(".property-page .expense-fields input,.property-page .expense-fields select,.property-page .allocation-editor input,.property-page .allocation-editor select,.property-page .accounting-export .export-controls input,.property-page .accounting-export .export-controls textarea{font-size:16px;line-height:1.35}");
    expect(stylesheet).toContain(".asset-detail>header,.asset-editor>header{display:flex;justify-content:space-between;align-items:start;height:auto;background:transparent;border:0;padding:0;position:static;top:auto;z-index:auto}");
    expect(stylesheet).toContain(".maintenance-panel>header{height:auto;background:transparent;border:0;padding:0;position:static;top:auto;z-index:auto}");
    expect(stylesheet).toContain(".maintenance-panel>header p,.maintenance-plans small,.maintenance-history small,.meter-entry small{font-size:15px;line-height:1.45}");
    expect(stylesheet).toContain(".maintenance-panel button,.meter-entry button{min-height:44px;font-size:15px;line-height:1.4}");
    expect(stylesheet).toContain(".asset-cost-panel>header{height:auto;background:transparent;border:0;padding:0;position:static;top:auto;z-index:auto}");
  });
});
