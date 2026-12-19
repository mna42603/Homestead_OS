import { describe, expect, it } from "vitest";
import { resolveSuiteConfig, safePath } from "./suiteConfig";
import { resolveSuiteCardState, sanitizeSuitePayload } from "./suiteStatus";

describe("suite configuration", () => {
  it("stays disabled without an explicit enabled flag and rejects unsafe paths", () => {
    expect(resolveSuiteConfig({ enabled: false })).toBeNull();
    expect(resolveSuiteConfig(null)).toBeNull();
    expect(safePath("https://example.test/kitchen")).toBeNull();
    expect(safePath("//cdn.example/app")).toBeNull();
    const config = resolveSuiteConfig({
      enabled: true,
      homeHref: "/",
      kitchenHref: "/kitchen/",
      apps: [{ id: "haven-view", label: "Haven View", href: "/haven-view/" }],
    });
    expect(config?.apps.map((app) => app.id)).toEqual(["homestead", "haven-view", "kitchen"]);
  });
});

describe("Kitchen suite status", () => {
  it("distinguishes shared, management, stale, unreachable, signed-out, and empty states", () => {
    const shared = sanitizeSuitePayload({
      contractVersion: 1,
      app: { id: "kitchen", name: "Kitchen", href: "/kitchen/" },
      generatedAt: "2026-12-19T19:30:00.000Z",
      freshUntil: "2026-12-19T19:35:00.000Z",
      meal: { day: "2026-12-19", dinner: { title: "Garden vegetable stew", serves: 4 }, state: "planned" },
    });
    expect(resolveSuiteCardState({ payload: shared, now: Date.parse("2026-12-19T19:32:00.000Z") })).toBe("normal");
    expect(resolveSuiteCardState({ payload: shared, now: Date.parse("2026-12-19T19:40:00.000Z") })).toBe("stale");
    expect(resolveSuiteCardState({ reachable: false })).toBe("unreachable");
    expect(resolveSuiteCardState({ signedIn: false, payload: shared })).toBe("signed-out");
    expect(resolveSuiteCardState({ disabled: true })).toBe("disabled");
    expect(resolveSuiteCardState({ payload: { ...shared!, meal: { state: "none" } }, now: Date.parse("2026-12-19T19:32:00.000Z") })).toBe("empty");
    const management = sanitizeSuitePayload({
      ...shared,
      grocery: { needed: 3 },
      scans: { counts: { waiting: 1, active: 0, readyForReview: 0, completed: 2 }, readerOnline: false },
    });
    expect(resolveSuiteCardState({ payload: management, now: Date.parse("2026-12-19T19:32:00.000Z") })).toBe("offline");
  });
});
