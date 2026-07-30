import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const stylesheet = readFileSync(new URL("./gardenLocationPicker.css", import.meta.url), "utf8");

describe("Garden map-location mobile typography", () => {
  it("keeps location setup labels, status copy, actions, and controls above the mobile readability floor", () => {
    expect(stylesheet).toContain(".garden-page .garden-modal .garden-location-head small,.garden-page .garden-modal .garden-location-head>a,.garden-page .garden-modal .garden-location-controls label,.garden-page .garden-modal .garden-map-canvas>span,.garden-page .garden-modal .garden-map-missing b,.garden-page .garden-modal .garden-map-missing p,.garden-page .garden-modal .garden-map-missing>a{font-size:15px;line-height:1.45}");
    expect(stylesheet).toContain(".garden-page .garden-modal .garden-location-controls input,.garden-page .garden-modal .garden-location-controls select{font-size:16px;line-height:1.35}");
  });
});
