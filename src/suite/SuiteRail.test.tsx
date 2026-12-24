// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SuiteRail } from "./SuiteRail";
import type { SuiteConfig } from "./suiteConfig";

const config: SuiteConfig = {
  enabled: true,
  homeHref: "/",
  kitchenStatusPath: "/kitchen/api/suite/status",
  apps: [
    { id: "homestead", label: "Homestead OS", href: "/" },
    { id: "haven-view", label: "Haven View", href: "/haven-view/" },
    { id: "kitchen", label: "Kitchen", href: "/kitchen/" },
  ],
};

let host: HTMLDivElement, root: ReturnType<typeof createRoot>;

beforeEach(() => {
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  document.body.innerHTML = "";
  document.documentElement.style.removeProperty("--suite-rail-h");
  window.matchMedia = ((query: string) => ({ matches: query.includes("max-width"), media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent() { return false; }, onchange: null })) as typeof window.matchMedia;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.documentElement.style.removeProperty("--suite-rail-h");
  vi.restoreAllMocks();
});

describe("SuiteRail height", () => {
  it("publishes the rendered rail height to --suite-rail-h", async () => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ x: 0, y: 0, top: 0, left: 0, bottom: 108, right: 390, width: 390, height: 108, toJSON: () => ({}) });
    await act(async () => root.render(<SuiteRail config={config} />));
    expect(document.documentElement.style.getPropertyValue("--suite-rail-h")).toBe("108px");
    expect(document.querySelector(".suite-rail")?.hasAttribute("data-compact")).toBe(true);
  });

  it("marks large text so the compact rail can wrap instead of clipping", async () => {
    vi.spyOn(window, "getComputedStyle").mockImplementation((element) => ({ fontSize: element === document.documentElement ? "32px" : "16px" }) as CSSStyleDeclaration);
    await act(async () => root.render(<SuiteRail config={config} />));
    expect(document.querySelector(".suite-rail")?.getAttribute("data-large-text")).toBe("true");
  });
});
