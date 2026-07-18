import type { HomesteadProfile } from "./homesteadProfile";

const fallbackFavicon = "/favicon.png?v=3";
type LogoRenderer = (source: string, documentRef: Document) => Promise<string>;
let updateSequence = 0;

function installFavicon(href: string, type: string, documentRef: Document) {
  const next = documentRef.createElement("link");
  next.id = "homestead-favicon";
  next.rel = "icon";
  next.type = type;
  next.setAttribute("sizes", "64x64");
  next.href = href;

  const icons = Array.from(documentRef.querySelectorAll<HTMLLinkElement>('link[rel~="icon"]'));
  const current = icons.shift();
  if (current) current.replaceWith(next);
  else documentRef.head.appendChild(next);
  icons.forEach((icon) => icon.remove());
  return next;
}

export function faviconHref(profile: Pick<HomesteadProfile, "logoDataUrl">) {
  return profile.logoDataUrl.trim() || fallbackFavicon;
}

export function logoFaviconDataUrl(source: string, documentRef: Document = document) {
  return new Promise<string>((resolve, reject) => {
    const image = documentRef.createElement("img");
    image.onload = () => {
      try {
        const canvas = documentRef.createElement("canvas");
        canvas.width = 64;
        canvas.height = 64;
        const context = canvas.getContext("2d");
        if (!context || !image.naturalWidth || !image.naturalHeight) {
          reject(new Error("The logo could not be prepared as a favicon."));
          return;
        }
        const scale = Math.min(56 / image.naturalWidth, 56 / image.naturalHeight);
        const width = Math.max(1, Math.round(image.naturalWidth * scale));
        const height = Math.max(1, Math.round(image.naturalHeight * scale));
        context.clearRect(0, 0, 64, 64);
        context.drawImage(image, Math.round((64 - width) / 2), Math.round((64 - height) / 2), width, height);
        resolve(canvas.toDataURL("image/png"));
      } catch (error) {
        reject(error);
      }
    };
    image.onerror = () => reject(new Error("The logo could not be loaded as a favicon."));
    image.src = source;
  });
}

export async function updateFavicon(
  profile: Pick<HomesteadProfile, "logoDataUrl">,
  documentRef: Document = document,
  renderLogo: LogoRenderer = logoFaviconDataUrl,
) {
  const sequence = ++updateSequence;
  const fallback = installFavicon(fallbackFavicon, "image/png", documentRef);
  if (!profile.logoDataUrl.trim()) return fallback;

  try {
    const renderedLogo = await renderLogo(profile.logoDataUrl, documentRef);
    if (sequence !== updateSequence) return fallback;
    return installFavicon(renderedLogo, "image/png", documentRef);
  } catch {
    return fallback;
  }
}
