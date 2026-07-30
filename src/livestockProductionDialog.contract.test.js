import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("Livestock production dialog contract", () => {
  it("uses the shared labelled dialog with an explicit close control", () => {
    const source = readFileSync(new URL("./LivestockProductionPanel.tsx", import.meta.url), "utf8");
    expect(source).toContain('AccessibleDialog titleId="livestock-production-entry-title"');
    expect(source).toContain('aria-label="Close production entry editor"');
    expect(source).toContain('id="livestock-production-entry-title"');
  });
});
