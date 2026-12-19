// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { DemoExperience } from "./DemoExperience";
import { createAppRuntime } from "./appMode";
import { installDemoNetworkIsolation, DemoNetworkBlockedError } from "./demoNetwork";
import { demoCapabilityRegistry, demoRouteFor, normalizeDemoRoute } from "./demoRegistry";
import { createDemoSeed, DEMO_NATIVE_STORAGE_KEY } from "./demoSeed";
import { installDemoStorage, migrateDemoDataset, type DemoStorageRuntime } from "./demoStorage";
import { getDemoRuntimeContext } from "./demoRuntimeContext";

let active: DemoStorageRuntime | null = null;
afterEach(() => {
  active?.destroy();
  active = null;
  window.localStorage.clear();
  window.sessionStorage.clear();
  vi.restoreAllMocks();
});

describe("demo mode authority", () => {
  it("defaults production and enables demo only from the dedicated build flag", () => {
    expect(createAppRuntime({}).mode).toBe("production");
    expect(createAppRuntime({ VITE_APP_MODE: "demo" }, "abc").isDemo).toBe(true);
  });
});

describe("browser-local demo storage", () => {
  it("seeds deterministic synthetic records inside one isolated native key", () => {
    const now = new Date("2026-07-18T12:00:00.000Z");
    const first = createDemoSeed(now);
    const second = createDemoSeed(now);
    expect(second).toEqual(first);
    window.localStorage.setItem("production.keep", "untouched");
    active = installDemoStorage(window, () => now);
    expect(localStorage.getItem("homestead.chores.v1")).toContain("demo-seed-task");
    active.destroy();
    active = null;
    expect(window.localStorage.getItem("production.keep")).toBe("untouched");
    expect(window.localStorage.getItem("homestead.chores.v1")).toBeNull();
    expect(window.localStorage.getItem(DEMO_NATIVE_STORAGE_KEY)).toBeTruthy();
  });

  it("preserves tester changes across reinstall and reset restores the seed", () => {
    active = installDemoStorage(window, () => new Date("2026-07-18T12:00:00.000Z"));
    localStorage.setItem("tester.change", "kept");
    active.destroy();
    active = null;
    active = installDemoStorage(window, () => new Date("2026-07-19T12:00:00.000Z"));
    expect(localStorage.getItem("tester.change")).toBe("kept");
    active.reset();
    expect(localStorage.getItem("tester.change")).toBeNull();
    expect(localStorage.getItem("homestead.chores.v1")).toContain("demo-seed-task");
  });

  it("versions acknowledgements and requires a new acknowledgement when the version changes", () => {
    active = installDemoStorage(window, () => new Date("2026-07-18T12:00:00.000Z"));
    expect(active.acknowledgementCurrent()).toBe(false);
    const acknowledgement = active.acknowledge();
    expect(acknowledgement.version).toMatch(/^\d{4}\.\d{2}\.\d{2}/);
    expect(active.acknowledgementCurrent()).toBe(true);
  });

  it("migrates old datasets and refuses future schemas without deleting them", () => {
    const migrated = migrateDemoDataset({ kind: "homestead-demo-dataset", schemaVersion: 0, records: {}, meta: {} });
    expect(migrated.schemaVersion).toBe(3);
    const raw = JSON.stringify({ kind: "homestead-demo-dataset", schemaVersion: 999, records: {}, meta: {} });
    window.localStorage.setItem(DEMO_NATIVE_STORAGE_KEY, raw);
    active = installDemoStorage(window);
    expect(active.state.state).toBe("incompatible");
    active.destroy();
    active = null;
    expect(window.localStorage.getItem(DEMO_NATIVE_STORAGE_KEY)).toBe(raw);
  });

  it("migrates Garden lifecycle records once and reset/export use the Phase 1 schema", () => {
    const stamp = "2026-07-18T12:00:00.000Z";
    const migrated = migrateDemoDataset({
      kind: "homestead-demo-dataset",
      schemaVersion: 1,
      seedVersion: "legacy",
      initializedAt: stamp,
      updatedAt: stamp,
      records: { "hearthland.garden.growing-areas.v1": JSON.stringify([{ id: "legacy-area", name: "Legacy", typeId: "wood-raised-bed", dimensions: { length: 8, width: 4, depth: 12 } }]) },
      meta: { starterRecordIds: { "growing-area": ["legacy-area"] } },
    }, () => new Date(stamp));
    expect(migrated.records["hearthland.garden.growing-areas.v1"]).toBeUndefined();
    const garden = JSON.parse(migrated.records["hearthland.garden.growing-areas.v2"]);
    expect(garden).toMatchObject({ schemaVersion: 2, areas: [{ id: "legacy-area", dimensions: { depth: { unit: "in", normalized: 1 } } }] });
    expect(migrateDemoDataset(migrated, () => new Date(stamp))).toEqual(migrated);
    active = installDemoStorage(window, () => new Date(stamp));
    expect(localStorage.getItem("hearthland.garden.growing-areas.v2")).toContain("demo-seed-growing-area");
    expect(active.createExport().records).toHaveProperty("hearthland.garden.growing-areas.v2");
    active.reset();
    expect(active.datasetSnapshot()?.schemaVersion).toBe(3);
    const gardenRecords = JSON.parse(localStorage.getItem("hearthland.garden.records.v1")!);
    expect(gardenRecords).toMatchObject({ schemaVersion: 2, riskObservations: [{ id: "demo-garden-observation-aphids" }], mitigationPlans: [{ id: "demo-garden-mitigation-scout", status: "draft" }] });
  });

  it("upgrades an existing Garden document with empty risk collections without changing its records", () => {
    const stamp = "2026-07-18T12:00:00.000Z";
    const existingPlan = { id: "existing-plan", cropId: "tomato" };
    const migrated = migrateDemoDataset({
      kind: "homestead-demo-dataset",
      schemaVersion: 2,
      seedVersion: "legacy",
      initializedAt: stamp,
      updatedAt: stamp,
      records: {
        "hearthland.garden.records.v1": JSON.stringify({
          schemaVersion: 1,
          areas: [],
          placements: [],
          specimens: [],
          plans: [existingPlan],
        }),
      },
      meta: { starterRecordIds: {} },
    }, () => new Date(stamp));
    const garden = JSON.parse(migrated.records["hearthland.garden.records.v1"]);
    expect(garden).toMatchObject({ schemaVersion: 2, plans: [existingPlan], riskObservations: [], mitigationPlans: [] });
    expect(migrateDemoDataset(migrated, () => new Date(stamp))).toEqual(migrated);
  });

  it("exports allowlisted demo records without secrets or production storage", () => {
    window.localStorage.setItem("production.secret", "do-not-export");
    active = installDemoStorage(window);
    localStorage.setItem("unlisted.apiToken", JSON.stringify({ token: "hidden" }));
    const exported = active.createExport();
    const json = JSON.stringify(exported);
    expect(exported.conversionPackage).toBe(false);
    expect(json).not.toContain("do-not-export");
    expect(json).not.toContain("hidden");
    expect(json).toContain("homestead.chores.v1");
  });
});

it("seeds one coherent browser-local walkthrough with fixture Weather context", () => {
  const seed = createDemoSeed(new Date("2026-07-28T12:00:00.000Z"));
  const tasks = JSON.parse(seed.records["homestead.chores.v1"]);
  const events = JSON.parse(seed.records["hearthland.calendar.events.v1"]);
  const garden = JSON.parse(seed.records["hearthland.garden.records.v1"]);
  const forecast = JSON.parse(seed.records["hearthland.weather.forecast.v1"]);
  const history = JSON.parse(seed.records["hearthland.weather.history.v1"]);
  expect(tasks.map((task: { title: string }) => task.title)).toContain("Begin hardening tomato starts");
  expect(events.some((event: { title: string; location: string }) => event.title === "Garden planning walk" && event.location === "Kitchen Garden Beds")).toBe(true);
  expect(garden.plans.some((plan: { cropId: string }) => plan.cropId === "tomato")).toBe(true);
  expect(forecast).toMatchObject({ location: "Pine Hollow Demo Farm", stale: false });
  expect(forecast.daily).toHaveLength(3);
  expect(history).toHaveLength(2);
});
describe("demo disclosure experience", () => {
  it("requires acknowledgement while keeping the warning visible afterward", async () => {
    active = installDemoStorage(window);
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => root.render(<DemoExperience storage={active!}><main>Application</main></DemoExperience>));
    expect(document.body.textContent).toContain("Know what this preview is before you begin");
    const enter = [...document.querySelectorAll("button")].find((button) => button.textContent?.includes("enter the demo"))!;
    await act(async () => enter.click());
    expect(active!.acknowledgementCurrent()).toBe(true);
    expect(document.body.textContent).not.toContain("Know what this preview is before you begin");
    expect(document.body.textContent).toContain("Demo / Not Production");
    await act(async () => root.unmount());
    host.remove();
  });

  it("lets a participant dismiss the large notice while keeping the compact demo status", async () => {
    active = installDemoStorage(window);
    active.acknowledge();
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => root.render(<DemoExperience storage={active!}><main>Application</main></DemoExperience>));
    const dismiss = document.querySelector<HTMLButtonElement>("[aria-label='Dismiss demo notice']")!;
    await act(async () => dismiss.click());
    expect(document.querySelector("[data-feedback-id='demo.disclosure-banner']")).toBeNull();
    expect(document.documentElement.classList.contains("demo-banner-dismissed")).toBe(true);
    await act(async () => root.unmount());
    expect(document.documentElement.classList.contains("demo-banner-dismissed")).toBe(false);
    host.remove();
  });

  it("dismisses acknowledged disclosure details and reset confirmation with Escape", async () => {
    active = installDemoStorage(window);
    active.acknowledge();
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => root.render(<DemoExperience storage={active!}><main>Application</main></DemoExperience>));
    const details = [...document.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent === "Details")!;
    details.focus();

    await act(async () => details.click());
    expect(document.querySelector("[data-feedback-id='demo.disclosure-dialog']")).not.toBeNull();
    await act(async () => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    expect(document.querySelector("[data-feedback-id='demo.disclosure-dialog']")).toBeNull();

    const reset = [...document.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent?.trim() === "Reset")!;
    await act(async () => reset.click());
    expect(document.querySelector("[data-feedback-id='demo.reset-dialog']")).not.toBeNull();
    await act(async () => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    expect(document.querySelector("[data-feedback-id='demo.reset-dialog']")).toBeNull();
    expect(details).toBe(document.activeElement);
    await act(async () => root.unmount());
    host.remove();
  });
});

describe("demo capability and isolation contracts", () => {
  it("registers unique stable pages, aliases, targets, and restrictions", () => {
    expect(normalizeDemoRoute("poultry")).toBe("livestock");
    expect(demoRouteFor("setup")?.pageId).toBe("page.setup.profile");
    expect(new Set(demoCapabilityRegistry.routes.map((route) => route.pageId)).size).toBe(demoCapabilityRegistry.routes.length);
    expect(demoCapabilityRegistry.routes.every((route) => route.feedbackTargets.length >= 5)).toBe(true);
    expect(demoCapabilityRegistry.blockedCapabilities).toContain("production-api");
    expect(demoCapabilityRegistry.accessSession).toEqual({ state: "not-configured", testerAlias: "LOCAL", suppliedBy: "#110" });
  });

  it("blocks every browser transport in demo and leaves production untouched", async () => {
    const productionFetch = vi.fn();
    const productionTarget = { fetch: productionFetch };
    const hostedFetch = vi.fn().mockResolvedValue(new Response("{}", { status: 201 }));
    const hostedTarget = {
      fetch: hostedFetch,
      location: { origin: "https://demo.invalid" },
      XMLHttpRequest: class {},
      WebSocket: class {},
      EventSource: class {},
    };
    const restoreHosted = installDemoNetworkIsolation(
      hostedTarget as unknown as Parameters<typeof installDemoNetworkIsolation>[0],
      true,
      ["/__demo/access/session", "/__demo/feedback"],
    );
    await (hostedTarget.fetch as typeof fetch)("/__demo/feedback", { method: "POST" });
    expect(hostedFetch).toHaveBeenCalledTimes(1);
    await expect((hostedTarget.fetch as typeof fetch)("https://production.invalid")).rejects.toBeInstanceOf(DemoNetworkBlockedError);
    restoreHosted();
    const restoreProduction = installDemoNetworkIsolation(productionTarget, false);
    expect(productionTarget.fetch).toBe(productionFetch);
    restoreProduction();

    const target = { fetch: productionFetch, XMLHttpRequest: class {}, WebSocket: class {}, EventSource: class {} };
    const restore = installDemoNetworkIsolation(target, true);
    await expect((target.fetch as typeof fetch)("https://production.invalid")).rejects.toBeInstanceOf(DemoNetworkBlockedError);
    expect(() => new (target.WebSocket as new () => unknown)()).toThrow(DemoNetworkBlockedError);
    restore();
    expect(target.fetch).toBe(productionFetch);
  });

  it("provides privacy-safe runtime context with stable selected targets", async () => {
    active = installDemoStorage(window);
    window.location.hash = "livestock";
    const target = document.createElement("button");
    target.dataset.feedbackId = "livestock.primary-action";
    target.dataset.entityType = "animal";
    target.dataset.demoRecordId = "demo-animal-juniper";
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 1440 });
    const desktop = await getDemoRuntimeContext(active, { target }, window);
    expect(desktop.pageId).toBe("page.livestock");
    expect(desktop.selectedFeedbackTargetId).toBe("livestock.primary-action");
    expect(desktop.device.class).toBe("desktop");
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 390 });
    const mobile = await getDemoRuntimeContext(active, { target }, window);
    expect(mobile.device.class).toBe("mobile");
    expect(JSON.stringify(mobile)).not.toMatch(/password|cookie|production\.secret/i);
  });
});
