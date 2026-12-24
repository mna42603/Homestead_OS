import { describe, expect, it } from "vitest";
import { hasHavenPalette, havenColors, havenTokens } from "./havenCreek";

describe("Haven Creek palette", () => {
  it("maps the canonical tokens and only activates for the Haven Creek profile", () => {
    expect(havenTokens.evergreen).toBe("#203b2d");
    expect(havenTokens.copper).toBe("#b29a70");
    expect(havenTokens.controlBorder).toBe("#8a7a5c");
    expect(hasHavenPalette({ applyBrandTheme: true, brandPrimary: havenColors.brandPrimary, brandBackground: havenColors.brandBackground })).toBe(true);
    expect(hasHavenPalette({ applyBrandTheme: false, brandPrimary: havenColors.brandPrimary, brandBackground: havenColors.brandBackground })).toBe(false);
    expect(hasHavenPalette({ applyBrandTheme: true, brandPrimary: "#2f5d50", brandBackground: "#f4f1e8" })).toBe(false);
  });
});
