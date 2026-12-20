import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const suiteRailCss = readFileSync(new URL("./suite/suiteRail.css", import.meta.url), "utf8");
const suiteRail = readFileSync(new URL("./suite/SuiteRail.tsx", import.meta.url), "utf8");
const gardenLayout = readFileSync(new URL("./gardenHavenLayout.css", import.meta.url), "utf8");
const navigation = readFileSync(new URL("./navigationSurfaces.css", import.meta.url), "utf8");
const haven = readFileSync(new URL("./havenCreek.css", import.meta.url), "utf8");

describe("Haven Creek visual UAT CSS contracts", () => {
  it("opens the compact Apps menu on-screen and closes it from outside click or Escape", () => {
    expect(suiteRailCss).toContain(".suite-rail[data-compact] .suite-apps ul");
    expect(suiteRailCss).toContain("left: 0;");
    expect(suiteRailCss).toContain("right: auto;");
    expect(suiteRailCss).toContain("max-width: calc(100vw - 1.5rem);");
    expect(suiteRail).toContain('event.key !== "Escape"');
    expect(suiteRail).toContain('document.addEventListener("pointerdown", closeOnOutsidePointer)');
    expect(suiteRail).toContain("alignAppsMenu");
  });

  it("stacks crop-plan cards and keeps action labels intact", () => {
    expect(gardenLayout).toContain("flex-direction: column;");
    expect(gardenLayout).toContain("align-items: stretch;");
    expect(gardenLayout).toContain(".plan-card-actions button");
    expect(gardenLayout).toContain("overflow-wrap: normal;");
    expect(gardenLayout).toContain("word-break: normal;");
    expect(gardenLayout).toContain("white-space: nowrap;");
    expect(gardenLayout).toContain("flex-wrap: wrap;");
  });

  it("keeps bottom navigation labels from splitting mid-word at large text", () => {
    expect(navigation).toContain("overflow-wrap: normal; word-break: normal; hyphens: manual;");
    expect(navigation).not.toContain(".mobile-navigation span { font-size: 15px; font-weight: 700; line-height: 1.25; overflow-wrap: anywhere;");
    expect(haven).toContain("overflow-wrap: normal;");
    expect(haven).toContain("word-break: normal;");
    expect(haven).toContain("hyphens: manual;");
    expect(haven).not.toContain(".shell[data-haven] .mobile-navigation span {\n    font-size: 0.9375rem;\n    white-space: normal;\n    overflow-wrap: anywhere;");
    expect(haven).toContain("min-height: 2.75rem;");
    expect(navigation).toContain("min-height: max(52px, 2.75rem);");
    expect(navigation).toContain(".mobile-navigation[data-large-text]");
    expect(haven).toContain(".shell[data-haven] .mobile-navigation[data-large-text]");
  });

  it("keeps What's New from pushing the account avatar off-screen", () => {
    expect(haven).toContain(".shell[data-haven] .whats-new-button");
    expect(haven).toContain("gap: 0.5rem;");
    expect(haven).not.toContain("white-space: nowrap;");
    expect(haven).toContain("@media (max-width: 45rem)");
    expect(haven).toContain(".shell[data-haven] .whats-new-button span");
    expect(haven).toContain(".shell[data-haven] .avatar");
    expect(haven).toContain("flex-wrap: wrap;");
  });
});
