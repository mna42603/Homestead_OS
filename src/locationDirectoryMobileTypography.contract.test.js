import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const stylesheet = readFileSync(new URL("./mobileInteractionContracts.css", import.meta.url), "utf8").replace(/\r\n/g, "\n");

describe("location directory mobile typography", () => {
  it("keeps location labels and touch controls readable on phones", () => {
    expect(stylesheet).toContain(".location-directory label,");
    expect(stylesheet).toContain("font-size: var(--phone-readable-text);\n    line-height: var(--phone-readable-line-height);");
    expect(stylesheet).toContain("min-height: var(--phone-touch-target);\n    font-size: var(--phone-control-text);");
    expect(stylesheet).toContain(".location-directory .location-results > button,");
  });
});
