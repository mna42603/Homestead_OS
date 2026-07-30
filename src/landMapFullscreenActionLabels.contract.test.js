import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const stylesheet = readFileSync(new URL("./landMapFullscreenActionLabels.css", import.meta.url), "utf8");
const page = readFileSync(new URL("./LandMapPage.tsx", import.meta.url), "utf8");

describe("land map fullscreen mobile actions", () => {
  it("keeps the map modes readable and named when fullscreen controls compact", () => {
    expect(stylesheet).toContain(".landmap-workspace.fullscreen .landmap-view-controls .landmap-mode-control");
    expect(stylesheet).toContain("font-size: 15px;");
    expect(stylesheet).toContain("min-height: 44px;");
    expect(page).toContain('aria-label="Move map"');
    expect(page).toContain('aria-label="Draw map feature"');
    expect(page).toContain('"landmap-mode-control"');
  });
});
