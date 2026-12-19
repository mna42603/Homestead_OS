import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const stylesheet = readFileSync(new URL("./mobileInteractionContracts.css", import.meta.url), "utf8").replace(/\r\n/g, "\n");

describe("Livestock production mobile typography", () => {
  it("keeps production summaries and action labels readable on phones", () => {
    expect(stylesheet).toContain(".production-panel .production-summary small,");
    expect(stylesheet).toContain("font-size: var(--phone-readable-text);\n    line-height: var(--phone-readable-line-height);");
    expect(stylesheet).toContain(".production-panel .production-heading button,");
    expect(stylesheet).toContain("min-height: var(--phone-touch-target);\n    font-size: var(--phone-readable-text);");
  });
});
