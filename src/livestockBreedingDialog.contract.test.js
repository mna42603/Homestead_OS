import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("Livestock breeding dialog contract", () => {
  it("uses the shared labelled dialog with an explicit close control", () => {
    const source = readFileSync(new URL("./LivestockBreedingPanel.tsx", import.meta.url), "utf8");
    expect(source).toContain('AccessibleDialog titleId="livestock-breeding-editor-title"');
    expect(source).toContain('aria-label="Close breeding editor"');
    expect(source).toContain('id="livestock-breeding-editor-title"');
  });
});
