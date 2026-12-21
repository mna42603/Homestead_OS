import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const page = readFileSync(new URL("./LivestockPage.tsx", import.meta.url), "utf8");
const sheet = readFileSync(new URL("./livestockEntry.css", import.meta.url), "utf8");
const calm = readFileSync(new URL("./calmModule.css", import.meta.url), "utf8");

describe("livestock entry modal layout", () => {
  it("keeps purpose checkboxes inline and isolates header, body, and footer scrolling", () => {
    expect(page).toContain('className="garden-modal calm-sheet livestock-entry-sheet"');
    expect(page).toContain('className="livestock-entry-header"');
    expect(page).toContain('className="livestock-entry-body"');
    expect(page).toContain('className="modal-actions livestock-entry-footer"');
    expect(page).toContain('fieldset className="livestock-purpose-choices"');
    expect(sheet).toContain("display: flex");
    expect(sheet).toContain("overflow-y: auto");
    expect(sheet).toContain("min-height: 2.75rem");
    expect(sheet).toContain("width: 22px");
    expect(calm).toContain('.calm-sheet input:not([type="checkbox"]):not([type="radio"])');
    expect(calm).toContain("flex: 0 0 22px");
  });
});
