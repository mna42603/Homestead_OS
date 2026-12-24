import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const frame = readFileSync(new URL("./landMapFrame.css", import.meta.url), "utf8");
const map = readFileSync(new URL("./landMap.css", import.meta.url), "utf8");
const page = readFileSync(new URL("./LandMapPage.tsx", import.meta.url), "utf8");
const service = readFileSync(new URL("./landMapService.ts", import.meta.url), "utf8");

describe("land map mobile viewport", () => {
  it("gives the inline canvas a definite size and fills it with cover framing", () => {
    expect(map).toContain("height:min(62vh,28rem)");
    expect(map).toContain("min-height:22.5rem");
    expect(map).toContain("width:100%;max-width:100%;min-width:0;aspect-ratio:14/9;background:#d9ddd7");
    expect(frame).toContain("width: max(100cqw, 155.555556cqh)");
    expect(frame).toContain("height: max(100cqh, 64.285714cqw)");
    expect(map).toContain(".north-indicator{position:absolute;z-index:8;left:9px;bottom:28px");
    expect(page).toContain("data-map-max-scale={MAP_MAX_SCALE}");
    expect(page).toContain("zoomMapView");
    expect(service).toContain("export const MAP_MAX_SCALE=64");
    expect(service).toContain("BASELINE_IMAGE_WIDTH=4000");
  });
});
