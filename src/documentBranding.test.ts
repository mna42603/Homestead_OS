// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { defaultFavicon, faviconFromLogo, setDocumentFavicon } from "./documentBranding";

afterEach(() => document.querySelectorAll('link[rel="icon"],link[rel="shortcut icon"]').forEach((link) => link.remove()));

describe("document branding", () => {
  it("replaces a stale favicon so Edge observes branding changes", () => {
    const stale = document.createElement("link"); stale.rel = "icon"; stale.href = "/old.ico"; document.head.append(stale);
    setDocumentFavicon("data:image/png;base64,AA==");
    const icons = document.querySelectorAll<HTMLLinkElement>('link[rel="icon"]');
    expect(icons).toHaveLength(1);
    expect(icons[0]).toMatchObject({ id: "homestead-favicon", type: "image/png", sizes: "64x64" });
    expect(icons[0].href).toContain("data:image/png;base64,AA==");
  });

  it("uses the application favicon when no uploaded logo exists", async () => {
    expect(await faviconFromLogo("")).toBe(defaultFavicon());
  });
});

