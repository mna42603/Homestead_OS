import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const sources = [
  ["GardenPage.tsx", "Add growing area"],
  ["PropertyPage.tsx", "Add asset"],
  ["TodoPage.tsx", "Add task"],
  ["CalendarPage.tsx", "Add event"],
];

describe("compact page-title actions", () => {
  it("keeps icon-only actions named when the shared 700px rule hides their labels", () => {
    for (const [fileName, label] of sources) {
      const source = readFileSync(new URL(`./${fileName}`, import.meta.url), "utf8");
      expect(source).toContain(`aria-label=\"${label}\"`);
    }
  });
});
