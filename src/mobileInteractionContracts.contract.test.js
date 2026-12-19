import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("./mobileInteractionContracts.css", import.meta.url), "utf8");
const main = readFileSync(new URL("./applicationStartup.tsx", import.meta.url), "utf8");
const migratedSheets = [
  "landMapMobileTypography", "landMapFullscreenActionLabels", "locationDirectoryMobileTypography",
  "livestockProductionMobileTypography", "livestockHousingMobileTypography", "livestockGroupsMobileTypography",
  "livestockCareMobileTypography", "livestockBreedingMobileTypography", "livestockHealthMobileTypography",
  "livestockPageMobileActionLabels", "pageTitleMobileActionLabels",
];

describe("shared mobile interaction contracts", () => {
  it("defines readable text, editable-control, and touch-target floors", () => {
    expect(css).toContain("--phone-readable-text: 15px");
    expect(css).toContain("--phone-control-text: 16px");
    expect(css).toContain("--phone-touch-target: 44px");
    expect(css).toContain("input:not([type=\"checkbox\"])");
    expect(css).toContain(".ui-touch-target");
    expect(css).toMatch(/\.welcome \.primary[\s\S]*font-size: var\(--phone-action-text\) !important/);
    expect(css).toMatch(/\.welcome span,[\s\S]*\.module-card p,[\s\S]*font-size: var\(--phone-readable-text\)/);
  });

  it("uses one shared entry point for migrated module-specific exceptions", () => {
    expect(main).toContain('import "./mobileInteractionContracts.css";');
    migratedSheets.forEach((sheet) => expect(main).not.toContain(`import "./${sheet}.css";`));
    expect(css).toContain(".landmap-page");
    expect(css).toContain(".livestock-page");
    expect(css).toContain(".page-title .primary");
  });
});