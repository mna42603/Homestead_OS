import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const stylesheet = readFileSync(new URL("./styles.css", import.meta.url), "utf8");

describe("Livestock mobile summary contract", () => {
  it("allows stat cards to shrink and keeps operational context readable", () => {
    expect(stylesheet).toContain(".livestock-page .livestock-stats article,.livestock-page .livestock-stats article>div{min-width:0}");
    expect(stylesheet).toContain(".livestock-page .livestock-stats{grid-template-columns:1fr}");
    expect(stylesheet).toContain(".livestock-page .livestock-stats small,.livestock-page .livestock-stats p,.livestock-page .records-heading p,.livestock-page .empty-records{font-size:15px;line-height:1.45;overflow-wrap:anywhere}");
  });
});
