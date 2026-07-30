import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("Livestock setup dialog contracts", () => {
  it("uses labelled shared dialogs for animal, group, and count workflows", () => {
    const source = readFileSync(new URL("./LivestockPage.tsx", import.meta.url), "utf8");
    for (const titleId of ["livestock-animal-editor-title", "livestock-group-editor-title", "livestock-count-adjustment-title"]) expect(source).toContain(`AccessibleDialog titleId="${titleId}"`);
    expect(source).toContain('aria-label="Close animal editor"');
    expect(source).toContain('aria-label="Close group editor"');
    expect(source).toContain('aria-label="Close count adjustment editor"');
  });
});
