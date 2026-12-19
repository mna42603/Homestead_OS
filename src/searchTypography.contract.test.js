import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const stylesheet = readFileSync(new URL("./navigationSurfaces.css", import.meta.url), "utf8");

describe("mobile search typography contract", () => {
  it("keeps destination results and their empty state readable on phones", () => {
    expect(stylesheet).toContain(".search-results a, .search-empty, .search-filters button, .search-freshness { font-size: 15px; line-height: 1.4; }");
  });
});
