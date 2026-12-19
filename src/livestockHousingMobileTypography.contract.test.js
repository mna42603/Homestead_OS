import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const stylesheet = readFileSync(new URL("./mobileInteractionContracts.css", import.meta.url), "utf8").replace(/\r\n/g, "\n");

describe("Livestock housing mobile typography", () => {
  it("keeps movement labels, history, and touch controls usable on phones", () => {
    expect(stylesheet).toContain(".housing-panel .housing-move-form label,");
    expect(stylesheet).toContain("font-size: var(--phone-readable-text);\n    line-height: var(--phone-readable-line-height);");
    expect(stylesheet).toContain(".housing-panel .housing-move-form select,");
    expect(stylesheet).toContain("min-height: var(--phone-touch-target);\n    font-size: var(--phone-control-text);");
  });
});
