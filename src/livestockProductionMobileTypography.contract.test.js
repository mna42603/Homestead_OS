import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const stylesheet = readFileSync(new URL("./livestockProductionMobileTypography.css", import.meta.url), "utf8").replace(/\r\n/g, "\n");

describe("Livestock production mobile typography", () => {
  it("keeps production summaries and action labels readable on phones", () => {
    expect(stylesheet).toContain(".production-panel .production-summary small,");
    expect(stylesheet).toContain("font-size: 15px;\n    line-height: 1.45;");
    expect(stylesheet).toContain(".production-panel .production-heading button,");
    expect(stylesheet).toContain("min-height: 44px;\n    font-size: 15px;");
  });
});
