import type { HomesteadProfile } from "./homesteadProfile";

export type BrandPalette = Pick<HomesteadProfile, "brandPrimary" | "brandSecondary" | "brandBackground" | "brandSurface" | "brandText" | "brandAccent"> & {
  swatches: string[];
  analyzedPixelCount: number;
};

type RGB = { r: number; g: number; b: number; count?: number };
const clamp = (value: number) => Math.max(0, Math.min(255, Math.round(value)));
const channel = (value: number) => {
  const normalized = value / 255;
  return normalized <= .04045 ? normalized / 12.92 : Math.pow((normalized + .055) / 1.055, 2.4);
};
const luminance = (color: RGB) => .2126 * channel(color.r) + .7152 * channel(color.g) + .0722 * channel(color.b);
const saturation = (color: RGB) => {
  const values = [color.r, color.g, color.b].map(value => value / 255);
  const max = Math.max(...values), min = Math.min(...values);
  return max === min ? 0 : (max - min) / (1 - Math.abs(max + min - 1));
};
const distance = (a: RGB, b: RGB) => Math.sqrt((a.r - b.r) ** 2 + (a.g - b.g) ** 2 + (a.b - b.b) ** 2);
const mix = (a: RGB, b: RGB, amount: number): RGB => ({ r: clamp(a.r + (b.r - a.r) * amount), g: clamp(a.g + (b.g - a.g) * amount), b: clamp(a.b + (b.b - a.b) * amount) });
const parseHex = (hex: string): RGB => ({ r: parseInt(hex.slice(1, 3), 16), g: parseInt(hex.slice(3, 5), 16), b: parseInt(hex.slice(5, 7), 16) });
export const toHex = (color: RGB) => "#" + [color.r, color.g, color.b].map(value => clamp(value).toString(16).padStart(2, "0")).join("");
export function contrastRatio(a: string, b: string) {
  const left = luminance(parseHex(a)), right = luminance(parseHex(b));
  return (Math.max(left, right) + .05) / (Math.min(left, right) + .05);
}
function readableOnWhite(color: RGB) {
  let next = color;
  for (let index = 0; index < 20 && contrastRatio(toHex(next), "#ffffff") < 4.5; index++) next = mix(next, { r: 0, g: 0, b: 0 }, .09);
  return next;
}
function quantize(value: number) { return Math.min(255, Math.round(value / 24) * 24); }

export function buildBrandPalette(pixelData: ArrayLike<number>): BrandPalette {
  const buckets = new Map<string, RGB>();
  let analyzedPixelCount = 0;
  for (let index = 0; index + 3 < pixelData.length; index += 4) {
    const alpha = pixelData[index + 3];
    if (alpha < 100) continue;
    const color = { r: quantize(pixelData[index]), g: quantize(pixelData[index + 1]), b: quantize(pixelData[index + 2]) };
    const light = luminance(color);
    if (light > .97 || light < .01) continue;
    analyzedPixelCount++;
    const key = toHex(color);
    const existing = buckets.get(key);
    if (existing) existing.count = (existing.count ?? 0) + 1; else buckets.set(key, { ...color, count: 1 });
  }
  const ranked = [...buckets.values()].sort((a, b) => (b.count ?? 0) - (a.count ?? 0));
  if (!ranked.length) throw new Error("The logo does not contain enough visible color to build a palette.");
  const chromatic = ranked.filter(color => saturation(color) >= .14 && luminance(color) > .025 && luminance(color) < .9);
  const base = chromatic[0] ?? ranked.find(color => luminance(color) < .75) ?? ranked[0];
  const primary = readableOnWhite(base);
  const secondarySource = chromatic.find(color => distance(color, base) >= 70) ?? ranked.find(color => distance(color, base) >= 85) ?? mix(base, { r: 255, g: 255, b: 255 }, .35);
  const secondary = mix(secondarySource, { r: 255, g: 255, b: 255 }, luminance(secondarySource) < .18 ? .18 : 0);
  const accentSource = chromatic.find(color => distance(color, base) >= 115 && distance(color, secondarySource) >= 65) ?? mix(base, { r: 206, g: 145, b: 67 }, .62);
  const background = mix(base, { r: 255, g: 255, b: 255 }, .93);
  const surface = mix(background, { r: 255, g: 255, b: 255 }, .75);
  const darkText = readableOnWhite(mix(primary, { r: 18, g: 25, b: 22 }, .72));
  const brandBackground = toHex(background);
  let brandText = toHex(darkText);
  if (contrastRatio(brandText, brandBackground) < 7) brandText = "#17231e";
  const swatches = [primary, secondary, background, accentSource].map(toHex);
  return {
    brandPrimary: toHex(primary),
    brandSecondary: toHex(secondary),
    brandBackground,
    brandSurface: toHex(surface),
    brandText,
    brandAccent: toHex(accentSource),
    swatches: [...new Set(swatches)],
    analyzedPixelCount,
  };
}

function loadImage(source: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("The uploaded logo could not be decoded."));
    image.src = source;
  });
}

export async function analyzeLogoPalette(source: string): Promise<BrandPalette> {
  const image = await loadImage(source);
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size; canvas.height = size;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Color analysis is unavailable in this browser.");
  context.clearRect(0, 0, size, size);
  const scale = Math.min(size / image.naturalWidth, size / image.naturalHeight);
  const width = Math.max(1, Math.round(image.naturalWidth * scale));
  const height = Math.max(1, Math.round(image.naturalHeight * scale));
  context.drawImage(image, Math.round((size - width) / 2), Math.round((size - height) / 2), width, height);
  return buildBrandPalette(context.getImageData(0, 0, size, size).data);
}
