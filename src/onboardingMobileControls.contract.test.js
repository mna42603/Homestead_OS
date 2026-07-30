import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const stylesheet = readFileSync(new URL("./onboarding.css", import.meta.url), "utf8");

describe("onboarding mobile controls", () => {
  it("keeps the palette toggle large enough to use on a phone", () => {
    expect(stylesheet).toContain("@media(max-width:650px){.theme-toggle{min-height:44px;font-size:15px;line-height:1.35}}");
  });
});
