import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const stylesheet = readFileSync(new URL("./mobileInteractionContracts.css", import.meta.url), "utf8");

describe("Livestock page mobile action labels", () => {
  it("keeps the primary page action visibly labeled on phones", () => {
    expect(stylesheet).toContain(".livestock-page .page-title .primary {");
    expect(stylesheet).toContain("min-height: var(--phone-touch-target);");
    expect(stylesheet).toContain("font-size: var(--phone-readable-text);");
  });
});
