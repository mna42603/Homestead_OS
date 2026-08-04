import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const stylesheet = readFileSync(new URL("./mobileInteractionContracts.css", import.meta.url), "utf8").replace(/\r\n/g, "\n");

describe("Livestock health mobile typography", () => {
  it("keeps private health records and the add action readable on phones", () => {
    expect(stylesheet).toContain("@media (max-width: 700px)");
    expect(stylesheet).toContain(".health-panel .health-heading p,");
    expect(stylesheet).toContain("font-size: var(--phone-readable-text);\n    line-height: var(--phone-readable-line-height);");
    expect(stylesheet).toContain(".health-panel .health-heading .primary {");
    expect(stylesheet).toContain("content: none;");
  });
});
