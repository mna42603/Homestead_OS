import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const stylesheet = readFileSync(new URL("./animalProfile.css", import.meta.url), "utf8");

describe("animal edit and remove sheet layout", () => {
  it("keeps sheet height inside the viewport and the close control in the corner", () => {
    expect(stylesheet).toContain(".garden-modal.calm-sheet.animal-edit-sheet");
    expect(stylesheet).toContain("max-height: calc(100vh - max(9rem, var(--demo-banner-height, 0px)) - 1.5rem);");
    expect(stylesheet).toContain("max-height: calc(100dvh - max(9rem, var(--demo-banner-height, 0px)) - 1.5rem);");
    expect(stylesheet).toContain("overflow-y: auto;");
    expect(stylesheet).toContain(".garden-modal.animal-edit-sheet > .modal-close");
    expect(stylesheet).toContain("width: 2.75rem;");
    expect(stylesheet).toContain("min-height: 2.75rem;");
    expect(stylesheet).toContain(".animal-remove-sheet .modal-actions button.animal-delete");
    expect(stylesheet).toContain("background: #6f2418 !important;");
  });
});
