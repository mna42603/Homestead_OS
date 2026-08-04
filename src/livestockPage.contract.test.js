import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const page = readFileSync(new URL("./LivestockPage.tsx", import.meta.url), "utf8");

describe("animal record row keyboard activation", () => {
  it("uses native button semantics while preserving the selected-record route", () => {
    expect(page).toContain('<button type="button" className="animal-row animal-row-link"');
    expect(page).toContain('aria-label={`Open ${animal.name} animal record`}');
    expect(page).toContain('aria-label="Add livestock group"');
    expect(page).toContain('aria-label="Add individual livestock record"');
    expect(page).toContain('aria-label={`Record change for ${group.name}`}');
    expect(page).toContain('sessionStorage.setItem("hearthland.open-animal", animal.id); window.location.hash = "animal-profile";');
  });
});
describe("animal quick-create fast path", () => {
  it("keeps breed, purpose, and care setup behind optional details", () => {
    expect(page).toContain('details className="livestock-editor-advanced"');    expect(page).toContain("Add identity, origin, and care details (optional)");
    expect(page).toContain("Unknown details stay visibly unknown");
    expect(page).toContain("Save and add another");
    expect(page).toContain("Add identifier");
    expect(page).toContain("Birth date precision");
  });
});