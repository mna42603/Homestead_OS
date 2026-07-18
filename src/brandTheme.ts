import type { HomesteadProfile } from "./homesteadProfile";

export type BrandFontTheme = { body: string; heading: string };
export const brandFontOptions: Array<{ id: HomesteadProfile["brandFont"]; name: string; description: string; sample: string; theme: BrandFontTheme }> = [
  { id: "hearthland", name: "Hearthland", description: "Editorial headings and a clean body", sample: "Newsreader, Georgia, serif", theme: { body: "DM Sans, sans-serif", heading: "Newsreader, Georgia, serif" } },
  { id: "modern", name: "Modern", description: "Simple system typography", sample: "system-ui, sans-serif", theme: { body: "system-ui, sans-serif", heading: "system-ui, sans-serif" } },
  { id: "classic", name: "Classic", description: "Traditional serif character", sample: "Georgia, serif", theme: { body: "Georgia, serif", heading: "Georgia, serif" } },
  { id: "friendly", name: "Friendly", description: "Rounded and approachable", sample: "Trebuchet MS, sans-serif", theme: { body: "Trebuchet MS, sans-serif", heading: "Trebuchet MS, sans-serif" } },
  { id: "clean", name: "Clean", description: "Familiar and highly readable", sample: "Arial, Helvetica, sans-serif", theme: { body: "Arial, Helvetica, sans-serif", heading: "Arial, Helvetica, sans-serif" } },
];

export function fontThemeFor(id: HomesteadProfile["brandFont"]): BrandFontTheme {
  return brandFontOptions.find(option => option.id === id)?.theme ?? brandFontOptions[0].theme;
}
