import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const stylesheet = readFileSync(new URL("./navigationSurfaces.css", import.meta.url), "utf8");
const globalStyles = readFileSync(new URL("./styles.css", import.meta.url), "utf8");

describe("mobile navigation layout contract", () => {
  it("does not force a wider document than a narrow viewport and keeps labels readable", () => {
    expect(globalStyles).toContain("@media(max-width:620px){body{min-width:0}}");
    expect(stylesheet).toContain(".app-main .content { padding-bottom: calc(var(--mobile-navigation-height, 136px) + 24px); }");
    expect(stylesheet).toContain("grid-auto-rows: minmax(60px, auto);");
    expect(stylesheet).toContain(".mobile-navigation span { font-size: 15px; font-weight: 700; line-height: 1.25;");
    expect(stylesheet).toContain(".notification-panel header{height:auto;background:transparent;position:static;top:auto;z-index:auto}");
    expect(stylesheet).toContain(".notification-panel small,.notification-panel footer,.notification-panel button{font-size:15px;line-height:1.4}");
  });
});
