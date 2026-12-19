import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const sources = [
  ["GardenPage.tsx", "Add growing area"],
  ["PropertyPage.tsx", "Add asset"],
  ["TodoPage.tsx", "Create task"],
  ["CalendarPage.tsx", "Create event"],
];

describe("compact page-title actions", () => {
  it("keeps compact actions named for assistive technology", () => {
    for (const [fileName, label] of sources) {
      const source = readFileSync(new URL(`./${fileName}`, import.meta.url), "utf8");
      expect(source).toContain(`aria-label=\"${label}\"`);
    }
  });

  it("restores readable labels for the shared page-title actions on mobile", () => {
    const stylesheet = readFileSync(new URL("./mobileInteractionContracts.css", import.meta.url), "utf8");
    const entrypoint = readFileSync(new URL("./applicationStartup.tsx", import.meta.url), "utf8");

    expect(stylesheet).toContain("@media (max-width: 700px)");
    expect(stylesheet).toContain(".page-title .primary");
    expect(stylesheet).toContain("font-size: var(--phone-readable-text)");
    expect(stylesheet).not.toContain("font-size: 0");
    expect(entrypoint).toContain('import "./mobileInteractionContracts.css";');
  });
});
