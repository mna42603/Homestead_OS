import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const stylesheet = readFileSync(new URL("./landMapMobileTypography.css", import.meta.url), "utf8").replace(/\r\n/g, "\n");

describe("land map mobile typography", () => {
  it("keeps map labels, location status, and controls at usable phone sizes", () => {
    expect(stylesheet).toContain("@media (max-width: 700px)");
    expect(stylesheet).toContain("font-size: 15px;\n    line-height: 1.45;");
    expect(stylesheet).toContain("min-height: 44px;\n    font-size: 16px;");
    expect(stylesheet).toContain(".landmap-page .landmap-location button,");
    expect(stylesheet).toContain(".landmap-page .saved-location > a {");
  });
});
