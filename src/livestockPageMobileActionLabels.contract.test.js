import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const stylesheet = readFileSync(new URL("./livestockPageMobileActionLabels.css", import.meta.url), "utf8");

describe("Livestock page mobile action labels", () => {
  it("keeps the primary page action visibly labeled on phones", () => {
    expect(stylesheet).toContain(".livestock-page .page-title .primary {");
    expect(stylesheet).toContain("min-height: 44px;");
    expect(stylesheet).toContain("font-size: 15px;");
  });
});
