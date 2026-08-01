import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const stylesheet = readFileSync(new URL("./locationDirectoryMobileTypography.css", import.meta.url), "utf8").replace(/\r\n/g, "\n");

describe("location directory mobile typography", () => {
  it("keeps location labels and touch controls readable on phones", () => {
    expect(stylesheet).toContain(".location-directory label,");
    expect(stylesheet).toContain("font-size: 15px;\n    line-height: 1.45;");
    expect(stylesheet).toContain("min-height: 44px;\n    font-size: 16px;");
    expect(stylesheet).toContain(".location-directory .location-results > button,");
  });
});
