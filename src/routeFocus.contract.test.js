import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const app = readFileSync(new URL("./App.tsx", import.meta.url), "utf8");

describe("route focus contract", () => {
  it("moves focus to the route content target and keeps that target programmatically focusable", () => {
    expect(app).toContain("shouldScrollRouteToTop(previousRouteRef.current, route)");
    expect(app).toContain("shouldFocusRouteContent(previousRoute, nextRoute)");
    expect(app).toContain('window.scrollTo({ top: 0, left: 0, behavior: "auto" })');
    expect(app).toContain("contentRef.current?.focus({ preventScroll: true })");
    expect(app).toContain('ref={contentRef} className="content" id="overview" tabIndex={-1}');
  });
});
