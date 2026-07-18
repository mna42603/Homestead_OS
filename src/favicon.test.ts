// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { emptyHomesteadProfile } from "./homesteadProfile";
import { faviconHref, updateFavicon } from "./favicon";

describe("dynamic favicon", () => {
  beforeEach(() => {
    document.head.innerHTML = "";
  });

  it("uses a branded H when no logo is selected", () => {
    const href = faviconHref(emptyHomesteadProfile());
    expect(href).toMatch(/^data:image\/svg\+xml,/);
    expect(decodeURIComponent(href)).toContain("M16 13h10v14h12V13h10v38");
  });

  it("uses the selected logo as the favicon", () => {
    const logoDataUrl = "data:image/png;base64,aG9tZXN0ZWFk";
    expect(faviconHref({ ...emptyHomesteadProfile(), logoDataUrl })).toBe(logoDataUrl);
  });

  it("creates and updates the favicon link", () => {
    const profile = emptyHomesteadProfile();
    const fallbackLink = updateFavicon(profile);
    expect(fallbackLink.rel).toBe("icon");
    expect(fallbackLink.type).toBe("image/svg+xml");

    const logoDataUrl = "data:image/webp;base64,aG9tZXN0ZWFk";
    const logoLink = updateFavicon({ ...profile, logoDataUrl });
    expect(logoLink).toBe(fallbackLink);
    expect(logoLink.getAttribute("href")).toBe(logoDataUrl);
    expect(logoLink.type).toBe("image/webp");
  });
});
