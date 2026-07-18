import type { HomesteadProfile } from "./homesteadProfile";

function safeHex(value: string, fallback: string) {
  return /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
}

export function faviconHref(profile: Pick<HomesteadProfile, "logoDataUrl" | "brandPrimary" | "brandBackground">) {
  if (profile.logoDataUrl.trim()) return profile.logoDataUrl;
  const primary = safeHex(profile.brandPrimary, "#2f5d50");
  const background = safeHex(profile.brandBackground, "#f4f1e8");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="${background}"/><path d="M16 13h10v14h12V13h10v38H38V36H26v15H16z" fill="${primary}"/></svg>`;
  return "data:image/svg+xml," + encodeURIComponent(svg);
}

export function updateFavicon(profile: Pick<HomesteadProfile, "logoDataUrl" | "brandPrimary" | "brandBackground">, documentRef: Document = document) {
  let link = documentRef.querySelector<HTMLLinkElement>('link[rel~="icon"]');
  if (!link) {
    link = documentRef.createElement("link");
    link.rel = "icon";
    documentRef.head.appendChild(link);
  }
  link.href = faviconHref(profile);
  if (profile.logoDataUrl.startsWith("data:image/svg")) link.type = "image/svg+xml";
  else if (profile.logoDataUrl.startsWith("data:image/png")) link.type = "image/png";
  else if (profile.logoDataUrl.startsWith("data:image/webp")) link.type = "image/webp";
  else if (profile.logoDataUrl.startsWith("data:image/jpeg")) link.type = "image/jpeg";
  else link.type = "image/svg+xml";
  return link;
}
