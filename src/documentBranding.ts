const fallbackFavicon = `${import.meta.env.BASE_URL}favicon.svg`;

export function setDocumentFavicon(href: string) {
  document.querySelectorAll<HTMLLinkElement>('link[rel="icon"],link[rel="shortcut icon"]').forEach((link) => link.remove());
  const link = document.createElement("link");
  link.id = "homestead-favicon";
  link.rel = "icon";
  link.type = href.startsWith("data:image/png") ? "image/png" : "image/svg+xml";
  link.sizes = href.startsWith("data:image/png") ? "64x64" : "any";
  link.href = href || fallbackFavicon;
  document.head.append(link);
}

export function faviconFromLogo(logoDataUrl: string): Promise<string> {
  if (!logoDataUrl) return Promise.resolve(fallbackFavicon);
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => {
      const canvas = document.createElement("canvas"), size = 64;
      canvas.width = size; canvas.height = size;
      const context = canvas.getContext("2d");
      if (!context || !image.naturalWidth || !image.naturalHeight) { resolve(logoDataUrl); return; }
      context.clearRect(0, 0, size, size);
      const scale = Math.min(size / image.naturalWidth, size / image.naturalHeight);
      const width = Math.max(1, Math.round(image.naturalWidth * scale)), height = Math.max(1, Math.round(image.naturalHeight * scale));
      context.drawImage(image, Math.round((size - width) / 2), Math.round((size - height) / 2), width, height);
      resolve(canvas.toDataURL("image/png"));
    };
    image.onerror = () => resolve(logoDataUrl);
    image.src = logoDataUrl;
  });
}

export function defaultFavicon() { return fallbackFavicon; }

