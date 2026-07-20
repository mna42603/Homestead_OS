export type BrandPalette = {
  brandPrimary: string;
  brandSecondary: string;
  brandBackground: string;
  brandSurface: string;
  brandText: string;
  brandAccent: string;
};

const clamp = (value: number, minimum: number, maximum: number) => Math.min(maximum, Math.max(minimum, value));

function hslFromRgb(red: number, green: number, blue: number): [number, number, number] {
  const r = red / 255, g = green / 255, b = blue / 255;
  const maximum = Math.max(r, g, b), minimum = Math.min(r, g, b), lightness = (maximum + minimum) / 2, delta = maximum - minimum;
  if (!delta) return [0, 0, lightness];
  const saturation = delta / (1 - Math.abs(2 * lightness - 1));
  const hue = maximum === r ? 60 * (((g - b) / delta) % 6) : maximum === g ? 60 * ((b - r) / delta + 2) : 60 * ((r - g) / delta + 4);
  return [(hue + 360) % 360, saturation, lightness];
}

function rgbFromHsl(hue: number, saturation: number, lightness: number): [number, number, number] {
  const chroma = (1 - Math.abs(2 * lightness - 1)) * saturation, section = hue / 60, x = chroma * (1 - Math.abs((section % 2) - 1));
  let rgb: [number, number, number] = section < 1 ? [chroma, x, 0] : section < 2 ? [x, chroma, 0] : section < 3 ? [0, chroma, x] : section < 4 ? [0, x, chroma] : section < 5 ? [x, 0, chroma] : [chroma, 0, x];
  const match = lightness - chroma / 2;
  rgb = rgb.map((value) => Math.round((value + match) * 255)) as [number, number, number];
  return rgb;
}

const hex = (values: [number, number, number]) => `#${values.map((value) => clamp(Math.round(value), 0, 255).toString(16).padStart(2, "0")).join("")}`;

export function brandPaletteFromRgb(red: number, green: number, blue: number): BrandPalette {
  const [hue, saturation] = hslFromRgb(red, green, blue), usefulSaturation = clamp(saturation, 0.38, 0.78);
  return {
    brandPrimary: hex(rgbFromHsl(hue, usefulSaturation, 0.31)),
    brandSecondary: hex(rgbFromHsl(hue, clamp(usefulSaturation * 0.62, 0.24, 0.52), 0.48)),
    brandBackground: hex(rgbFromHsl(hue, clamp(usefulSaturation * 0.18, 0.06, 0.16), 0.96)),
    brandSurface: hex(rgbFromHsl(hue, clamp(usefulSaturation * 0.08, 0.02, 0.08), 0.99)),
    brandText: hex(rgbFromHsl(hue, clamp(usefulSaturation * 0.42, 0.18, 0.36), 0.18)),
    brandAccent: hex(rgbFromHsl((hue + 180) % 360, clamp(usefulSaturation + 0.08, 0.46, 0.82), 0.58)),
  };
}

export function dominantBrandPalette(pixels: Uint8ClampedArray): BrandPalette {
  const colors = new Map<string, { red: number; green: number; blue: number; count: number; score: number }>();
  for (let index = 0; index < pixels.length; index += 4) {
    const red = pixels[index], green = pixels[index + 1], blue = pixels[index + 2], alpha = pixels[index + 3];
    if (alpha < 128) continue;
    const maximum = Math.max(red, green, blue), minimum = Math.min(red, green, blue), spread = maximum - minimum, lightness = (maximum + minimum) / 510;
    if (spread < 24 || lightness < 0.06 || lightness > 0.94) continue;
    const key = `${red >> 4}-${green >> 4}-${blue >> 4}`, current = colors.get(key) ?? { red: 0, green: 0, blue: 0, count: 0, score: 0 };
    current.red += red; current.green += green; current.blue += blue; current.count += 1; current.score += 1 + spread / 255;
    colors.set(key, current);
  }
  const winner = [...colors.values()].sort((left, right) => right.score - left.score)[0];
  return winner ? brandPaletteFromRgb(winner.red / winner.count, winner.green / winner.count, winner.blue / winner.count) : brandPaletteFromRgb(47, 93, 80);
}

