import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const stylesheet = readFileSync(new URL("./livestockBreedingMobileTypography.css", import.meta.url), "utf8").replace(/\r\n/g, "\n");

describe("Livestock breeding mobile typography", () => {
  it("keeps breeding actions and routine metadata readable on phones", () => {
    expect(stylesheet).toContain("@media (max-width: 700px)");
    expect(stylesheet).toContain(".breeding-panel .breeding-heading p,");
    expect(stylesheet).toContain("font-size: 15px;\n    line-height: 1.45;");
    expect(stylesheet).toContain(".breeding-panel .breeding-heading .primary,");
    expect(stylesheet).toContain("content: none;");
  });
});
