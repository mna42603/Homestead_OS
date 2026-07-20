import { describe, expect, it } from "vitest";
import { brandPaletteFromRgb, dominantBrandPalette } from "./brandPalette";

describe("logo-derived brand palette", () => {
  it("creates a complete, distinct theme with a complementary accent", () => {
    const palette = brandPaletteFromRgb(180, 50, 42);
    expect(Object.values(palette)).toHaveLength(6);
    for (const color of Object.values(palette)) expect(color).toMatch(/^#[0-9a-f]{6}$/);
    expect(palette.brandPrimary).not.toBe(palette.brandAccent);
    expect(palette.brandBackground).not.toBe(palette.brandText);
  });

  it("ignores transparent and neutral pixels and chooses the dominant usable hue", () => {
    const palette = dominantBrandPalette(new Uint8ClampedArray([
      255, 255, 255, 255, 0, 0, 0, 0,
      180, 50, 42, 255, 181, 51, 43, 255,
    ]));
    expect(palette).toEqual(brandPaletteFromRgb(180.5, 50.5, 42.5));
  });

  it("falls back to the Hearthland hue when a logo has no usable color", () => {
    expect(dominantBrandPalette(new Uint8ClampedArray([255, 255, 255, 255]))).toEqual(brandPaletteFromRgb(47, 93, 80));
  });
});

