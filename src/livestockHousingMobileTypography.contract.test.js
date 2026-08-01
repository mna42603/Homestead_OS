import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const stylesheet = readFileSync(new URL("./livestockHousingMobileTypography.css", import.meta.url), "utf8").replace(/\r\n/g, "\n");

describe("Livestock housing mobile typography", () => {
  it("keeps movement labels, history, and touch controls usable on phones", () => {
    expect(stylesheet).toContain(".housing-panel .housing-move-form label,");
    expect(stylesheet).toContain("font-size: 15px;\n    line-height: 1.45;");
    expect(stylesheet).toContain(".housing-panel .housing-move-form select,");
    expect(stylesheet).toContain("min-height: 44px;\n    font-size: 16px;");
  });
});
