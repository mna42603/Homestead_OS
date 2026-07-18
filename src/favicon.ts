import type { HomesteadProfile } from "./homesteadProfile";

const fallbackFavicon = "/favicon.svg";

function logoType(logoDataUrl: string) {
  if (logoDataUrl.startsWith("data:image/svg")) return "image/svg+xml";
  if (logoDataUrl.startsWith("data:image/png")) return "image/png";
  if (logoDataUrl.startsWith("data:image/webp")) return "image/webp";
  if (logoDataUrl.startsWith("data:image/jpeg")) return "image/jpeg";
  return "image/svg+xml";
}

export function faviconHref(profile: Pick<HomesteadProfile, "logoDataUrl">) {
  return profile.logoDataUrl.trim() || fallbackFavicon;
}

export function updateFavicon(
  profile: Pick<HomesteadProfile, "logoDataUrl">,
  documentRef: Document = document,
) {
  const next = documentRef.createElement("link");
  next.id = "homestead-favicon";
  next.rel = "icon";
  next.type = logoType(profile.logoDataUrl);
  next.href = faviconHref(profile);

  const icons = Array.from(documentRef.querySelectorAll<HTMLLinkElement>('link[rel~="icon"]'));
  const current = icons.shift();
  if (current) current.replaceWith(next);
  else documentRef.head.appendChild(next);
  icons.forEach((icon) => icon.remove());
  return next;
}
