import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const stylesheet = readFileSync(new URL("./onboarding.css", import.meta.url), "utf8");

describe("onboarding mobile controls", () => {
  it("keeps the palette toggle large enough to use on a phone", () => {
    expect(stylesheet).toContain("@media(max-width:650px){.theme-toggle{min-height:44px;font-size:15px;line-height:1.35}");
  });

  it("keeps selectable setup-card labels and helpers readable on a phone", () => {
    expect(stylesheet).toContain(".palette-option b,.font-option>b,.interest-choice b,.location-level b{font-size:15px;line-height:1.35}");
    expect(stylesheet).toContain(".palette-option small,.font-option>small,.interest-choice small,.location-level p{font-size:15px;line-height:1.45}");
  });

  it("keeps custom color selectors large enough to use on a phone", () => {
    expect(stylesheet).toContain(".derived-colors label{grid-template-columns:44px auto;font-size:15px}");
    expect(stylesheet).toContain(".derived-colors input{width:44px;height:44px}");
  });
});
