// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
const fixtures = vi.hoisted(() => ({ resources: { one: { id: "resource:one", title: "Field notebook" } } as Record<string, { id: string; title: string }> }));
vi.mock("./homeschoolResources", () => ({ loadResourceLibrary: () => ({ resources: fixtures.resources }) }));
vi.mock("./homeschoolResourcePlans", () => ({ loadResourcePlans: () => ({ items: {} }) }));
vi.mock("./homeschoolPlanning", () => ({ loadHomeschoolPlanning: () => ({ courses: { science: { id: "course:science", title: "Garden science" } } }) }));
vi.mock("./homeschoolRecords", () => ({ visibleHomeschoolRecords: () => ({ records: {}, evidence: { sketch: { id: "evidence:sketch", label: "Seed sketch" } } }) }));
import { HomeschoolMappingTarget } from "./HomeschoolMappingTarget";

it("offers named targets for each selected type and refreshes newly saved resources", async () => {
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const host = document.createElement("div"); document.body.append(host); const root = createRoot(host);
  try {
    await act(async () => root.render(<HomeschoolMappingTarget actor={{ id: "owner" }} />));
    expect(host.textContent).toContain("Field notebook");
    fixtures.resources.two = { id: "resource:two", title: "New bird guide" };
    await act(async () => window.dispatchEvent(new Event("hearthland-homeschool-resources-change")));
    expect(host.textContent).toContain("New bird guide");
    const type = host.querySelector<HTMLSelectElement>('select[name="type"]')!;
    await act(async () => { type.value = "course"; type.dispatchEvent(new Event("change", { bubbles: true })); });
    expect(host.textContent).toContain("Garden science");
    expect(host.textContent).not.toContain("Field notebook");
    expect(host.querySelector<HTMLSelectElement>('select[name="target"]')!.value).toBe("");
    await act(async () => { type.value = "evidence"; type.dispatchEvent(new Event("change", { bubbles: true })); });
    expect(host.textContent).toContain("Seed sketch");
    await act(async () => { type.value = "record"; type.dispatchEvent(new Event("change", { bubbles: true })); });
    expect(host.textContent).toContain("No matching items yet");
  } finally { await act(async () => root.unmount()); host.remove(); }
});