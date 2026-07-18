// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { emptyHomesteadProfile } from "./homesteadProfile";
import { faviconHref, updateFavicon } from "./favicon";

describe("dynamic favicon", () => {
  beforeEach(() => {
    document.head.innerHTML = "";
  });

  it("uses the static H PNG when no logo is selected", () => {
    expect(faviconHref(emptyHomesteadProfile())).toBe("/favicon.png?v=3");
  });

  it("recognizes the selected logo as the favicon source", () => {
    const logoDataUrl = "data:image/png;base64,aG9tZXN0ZWFk";
    expect(faviconHref({ ...emptyHomesteadProfile(), logoDataUrl })).toBe(logoDataUrl);
  });

  it("renders an uploaded logo to a small PNG and replaces the link", async () => {
    const original = document.createElement("link");
    original.rel = "icon";
    original.href = "/favicon.png?v=3";
    document.head.appendChild(original);

    const logoDataUrl = "data:image/webp;base64,aG9tZXN0ZWFk";
    const rendered = "data:image/png;base64,c21hbGwtZmF2aWNvbg==";
    const logoLink = await updateFavicon(
      { ...emptyHomesteadProfile(), logoDataUrl },
      document,
      async (source) => {
        expect(source).toBe(logoDataUrl);
        return rendered;
      },
    );

    expect(logoLink).not.toBe(original);
    expect(logoLink.getAttribute("href")).toBe(rendered);
    expect(logoLink.type).toBe("image/png");
    expect(logoLink.getAttribute("sizes")).toBe("64x64");
    expect(document.querySelectorAll('link[rel~="icon"]')).toHaveLength(1);
  });

  it("keeps the H favicon when logo rendering fails", async () => {
    const link = await updateFavicon(
      { ...emptyHomesteadProfile(), logoDataUrl: "data:image/png;base64,bad" },
      document,
      async () => {
        throw new Error("bad image");
      },
    );
    expect(link.getAttribute("href")).toBe("/favicon.png?v=3");
  });
});
