import { describe, expect, it } from "vitest";
import { buildBrandPalette, contrastRatio } from "./brandPalette";
import { brandFontOptions, fontThemeFor } from "./brandTheme";

function pixels(colors: Array<{ color: [number, number, number]; count: number }>) {
  return new Uint8ClampedArray(colors.flatMap(item => Array.from({ length: item.count }, () => [...item.color, 255]).flat()));
}

describe("logo brand palette", () => {
  const sample = pixels([
    { color: [52, 103, 65], count: 120 },
    { color: [198, 145, 61], count: 50 },
    { color: [120, 151, 95], count: 35 },
    { color: [246, 242, 226], count: 80 },
  ]);

  it("extracts a coordinated palette deterministically", () => {
    const first = buildBrandPalette(sample);
    const second = buildBrandPalette(sample);
    expect(first).toEqual(second);
    expect(first.swatches.length).toBeGreaterThanOrEqual(3);
    expect(first.brandPrimary).not.toBe(first.brandBackground);
    expect(first.analyzedPixelCount).toBeGreaterThan(0);
  });

  it("keeps white button text and page text readable", () => {
    const palette = buildBrandPalette(sample);
    expect(contrastRatio(palette.brandPrimary, "#ffffff")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(palette.brandText, palette.brandBackground)).toBeGreaterThanOrEqual(7);
  });

  it("rejects images without enough visible color", () => {
    const empty = pixels([{ color: [255, 255, 255], count: 20 }]);
    expect(() => buildBrandPalette(empty)).toThrow(/enough visible color/);
  });
});

describe("brand font selection", () => {
  it("provides a working theme for every visible font option", () => {
    expect(brandFontOptions).toHaveLength(5);
    for (const option of brandFontOptions) {
      const theme = fontThemeFor(option.id);
      expect(theme.body).toBeTruthy();
      expect(theme.heading).toBeTruthy();
    }
    expect(new Set(brandFontOptions.map(option => fontThemeFor(option.id).body)).size).toBe(5);
  });
});
