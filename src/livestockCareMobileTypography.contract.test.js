import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const stylesheet = readFileSync(new URL("./mobileInteractionContracts.css", import.meta.url), "utf8").replace(/\r\n/g, "\n");

describe("Livestock care mobile typography", () => {
  it("keeps care routines and actions readable on phones", () => {
    expect(stylesheet).toContain(".care-panel .care-heading p,");
    expect(stylesheet).toContain("font-size: var(--phone-readable-text);\n    line-height: var(--phone-readable-line-height);");
    expect(stylesheet).toContain(".care-panel .care-heading select,");
    expect(stylesheet).toContain("min-height: var(--phone-touch-target);\n    font-size: var(--phone-readable-text);");
  });
});
