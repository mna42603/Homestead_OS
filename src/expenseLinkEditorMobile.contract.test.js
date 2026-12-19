import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const styles = readFileSync(new URL("./property.css", import.meta.url), "utf8");

describe("expense link editor mobile touch target", () => {
  it("keeps the fixed mobile dialog close control at least 44px", () => {
    expect(styles).toMatch(/@media\(max-width:620px\)\{\.expense-link-close\{min-width:44px;min-height:44px\}\}/);
  });
});
