// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { emptyHomesteadProfile } from "./homesteadProfile";
import { faviconHref, updateFavicon } from "./favicon";

describe("dynamic favicon", () => {
  beforeEach(() => {
    document.head.innerHTML = "";
  });

  it("uses the static H favicon when no logo is selected", () => {
    expect(faviconHref(emptyHomesteadProfile())).toBe("/favicon.svg");
  });

  it("uses the selected logo as the favicon", () => {
    const logoDataUrl = "data:image/png;base64,aG9tZXN0ZWFk";
    expect(faviconHref({ ...emptyHomesteadProfile(), logoDataUrl })).toBe(logoDataUrl);
  });

  it("replaces the favicon link so Chrome notices logo changes", () => {
    const original = document.createElement("link");
    original.rel = "icon";
    original.href = "/favicon.svg";
    document.head.appendChild(original);

    const fallbackLink = updateFavicon(emptyHomesteadProfile());
    expect(fallbackLink).not.toBe(original);
    expect(fallbackLink.id).toBe("homestead-favicon");
    expect(fallbackLink.getAttribute("href")).toBe("/favicon.svg");

    const logoDataUrl = "data:image/webp;base64,aG9tZXN0ZWFk";
    const logoLink = updateFavicon({ ...emptyHomesteadProfile(), logoDataUrl });
    expect(logoLink).not.toBe(fallbackLink);
    expect(logoLink.getAttribute("href")).toBe(logoDataUrl);
    expect(logoLink.type).toBe("image/webp");
    expect(document.querySelectorAll('link[rel~="icon"]')).toHaveLength(1);
  });
});
