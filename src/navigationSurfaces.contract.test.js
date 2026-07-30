import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const stylesheet = readFileSync(new URL("./navigationSurfaces.css", import.meta.url), "utf8");
const globalStyles = readFileSync(new URL("./styles.css", import.meta.url), "utf8");

describe("mobile navigation layout contract", () => {
  it("does not force a wider document than a narrow viewport and keeps labels readable", () => {
    expect(globalStyles).toContain("@media(max-width:620px){body{min-width:0}}");
    expect(stylesheet).toContain(".mobile-navigation span { font-size: 12px;");
  });
});
