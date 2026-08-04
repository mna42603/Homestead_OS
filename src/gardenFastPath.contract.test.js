import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const page = readFileSync(new URL("./GardenPage.tsx", import.meta.url), "utf8");

describe("Garden growing-area fast path", () => {
  it("keeps optional description, parent, and tag fields behind a closed disclosure", () => {
    expect(page).toContain('details className="garden-optional-details wide"');
    expect(page).toContain("Add details (optional)");
    expect(page).toContain("Description, parent area, and tags can be added now or after the growing area is created.");
  });
});