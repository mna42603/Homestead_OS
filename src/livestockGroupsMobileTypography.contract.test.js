import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const stylesheet = readFileSync(new URL("./livestockGroupsMobileTypography.css", import.meta.url), "utf8").replace(/\r\n/g, "\n");

describe("Livestock group mobile typography", () => {
  it("keeps group actions labeled and group details readable on phones", () => {
    expect(stylesheet).toContain(".livestock-page .livestock-actions > button:not(.primary),");
    expect(stylesheet).toContain("font-size: 15px;\n    line-height: 1.4;");
    expect(stylesheet).toContain(".livestock-page .group-row h3,");
    expect(stylesheet).toContain("font-size: 15px;\n    line-height: 1.45;");
  });
});
