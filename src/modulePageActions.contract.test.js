import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const styles = readFileSync(new URL("./modulePageActions.css", import.meta.url), "utf8");

describe("module page action mobile contract", () => {
  it("keeps title actions in a full-width grid below the title on phones", () => {
    expect(styles).toContain(".page-title:has(> .module-page-actions)");
    expect(styles).toContain("flex-direction: column");
    expect(styles).toContain("grid-template-columns: minmax(0, 1fr)");
    expect(styles).toContain("width: 100% !important");
  });
});