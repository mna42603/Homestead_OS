import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const stylesheet = readFileSync(new URL("./livestockCareMobileTypography.css", import.meta.url), "utf8").replace(/\r\n/g, "\n");

describe("Livestock care mobile typography", () => {
  it("keeps care routines and actions readable on phones", () => {
    expect(stylesheet).toContain(".care-panel .care-heading p,");
    expect(stylesheet).toContain("font-size: 15px;\n    line-height: 1.45;");
    expect(stylesheet).toContain(".care-panel .care-heading select,");
    expect(stylesheet).toContain("min-height: 44px;\n    font-size: 15px;");
  });
});
