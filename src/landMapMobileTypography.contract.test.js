import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const stylesheet = readFileSync(new URL("./mobileInteractionContracts.css", import.meta.url), "utf8").replace(/\r\n/g, "\n");

describe("land map mobile typography", () => {
  it("keeps map labels, location status, and controls at usable phone sizes", () => {
    expect(stylesheet).toContain("@media (max-width: 700px)");
    expect(stylesheet).toContain("font-size: var(--phone-readable-text);\n    line-height: var(--phone-readable-line-height);");
    expect(stylesheet).toContain("min-height: var(--phone-touch-target);\n    font-size: var(--phone-control-text);");
    expect(stylesheet).toContain(".landmap-page .landmap-location button,");
    expect(stylesheet).toContain(".landmap-page .saved-location > a {");
  });
});
