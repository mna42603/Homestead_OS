import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const page = readFileSync(new URL("./SalesAdBuilder.tsx", import.meta.url), "utf8");
const stylesheet = readFileSync(new URL("./salesAd.css", import.meta.url), "utf8");

describe("sales ad compact print action", () => {
  it("keeps the icon-only phone action programmatically named", () => {
    expect(stylesheet).toContain(".sales-builder .page-title .primary{font-size:0");
    expect(page).toContain('aria-label="Print or save sales ad as PDF"');
    expect(page).toContain("onClick={() => window.print()}");
  });
});
