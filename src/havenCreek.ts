// Haven Creek editorial colors. Preserve household names and custom artwork.
export const havenColors = {
  brandPrimary: "#203b2d",
  brandSecondary: "#b29a70",
  brandBackground: "#faf5eb",
  brandSurface: "#fffaf0",
  brandText: "#342c24",
  brandAccent: "#9a4320",
} as const;

export const havenTokens = {
  evergreen: "#203b2d",
  deep: "#123333",
  ivory: "#faf5eb",
  paper: "#fffaf0",
  rail: "#efe6d3",
  sage: "#dce1ce",
  copper: "#b29a70",
  clay: "#9a4320",
  text: "#342c24",
  muted: "#574c3f",
  line: "#d8c8ab",
  controlBorder: "#8a7a5c",
} as const;

export const havenAppearance = {
  ...havenColors,
  applyBrandTheme: true,
  brandFont: "classic",
} as const;

export function hasHavenPalette(profile: {
  applyBrandTheme: boolean;
  brandPrimary: string;
  brandBackground: string;
}) {
  return (
    profile.applyBrandTheme &&
    profile.brandPrimary === havenColors.brandPrimary &&
    profile.brandBackground === havenColors.brandBackground
  );
}
