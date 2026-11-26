// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { initializeContextAuthority } from "./contextModel";
import { getModuleState, getCapabilityState, initializeSettingsAuthority } from "./settingsRegistry";
import { OnboardingPage } from "./OnboardingPage";
import { WeatherSettings, loadWeatherConfig } from "./WeatherSettings";
import { hasProviderConsent } from "./application/externalAdapters";
import { loadHomesteadProfile } from "./homesteadProfile";
import { productionDataPlatform } from "./dataPlatformRuntime";
import * as localApi from "./localApi";
let host: HTMLDivElement, root: ReturnType<typeof createRoot>;
beforeEach(() => {
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear(); sessionStorage.clear(); initializeContextAuthority(localStorage); initializeSettingsAuthority(localStorage);
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); vi.restoreAllMocks(); host.remove(); localStorage.clear(); sessionStorage.clear(); });
const settle = async () => { await act(async () => { await new Promise(resolve => setTimeout(resolve, 850)); }); };
const click = async (label: string) => { const button = [...host.querySelectorAll<HTMLButtonElement>("button")].find(item => item.textContent?.trim() === label); expect(button).toBeTruthy(); await act(async () => button!.click()); };
const enter = async (element: HTMLInputElement | HTMLSelectElement, value: string) => {
  await act(async () => { const proto = element instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(element, value); element.dispatchEvent(new Event(element instanceof HTMLSelectElement ? "change" : "input", { bubbles: true })); });
};
it("starts with optional profile sections closed and retains their edits across collapsing and save", async () => {
  await act(async () => root.render(<OnboardingPage/>));
  expect(host.querySelectorAll("details")).toHaveLength(5);
  expect([...host.querySelectorAll("details")].every(item => !item.open)).toBe(true);
  expect(host.textContent).not.toContain("What do you want to manage?");
  const section = [...host.querySelectorAll("details")].find(item => item.querySelector("summary")?.textContent?.startsWith("Land Map"))!;
  section.open = true;
  await enter(section.querySelector<HTMLInputElement>('input[autocomplete="street-address"]')!, "123 Farm Rd, Town, TX 78624");
  section.open = false; section.open = true;
  expect(section.querySelector<HTMLInputElement>('input[autocomplete="street-address"]')!.value).toBe("123 Farm Rd, Town, TX 78624");
  await settle();
  expect(loadHomesteadProfile().address).toBe("123 Farm Rd, Town, TX 78624");
  expect(host.textContent).toContain("Saved");
});
it("saves weather off without a location and refuses enabled weather without approval", async () => {
  await act(async () => root.render(<WeatherSettings/>));
  await enter(host.querySelectorAll<HTMLSelectElement>("select")[1], "celsius");
  await settle();
  expect(host.querySelector('[role="alert"]')).toBeNull();
  expect(host.textContent).toContain("Saved");
  await enter(host.querySelector<HTMLInputElement>('input[autocomplete="postal-code"]')!, "78624");
  await act(async () => host.querySelector<HTMLInputElement>('.switch input')!.click());
  await settle();
  expect(host.querySelector('[role="alert"]')?.textContent).toContain("Approve the selected service");
  expect(loadWeatherConfig().enabled).toBe(false);
});
it("approves only the selected provider inline, without enabling it or making a provider request", async () => {
  const fetch = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("Unexpected network"));
  await act(async () => root.render(<WeatherSettings/>));
  expect(host.querySelectorAll('.external-provider')).toHaveLength(1);
  await act(async () => host.querySelector<HTMLInputElement>('.consent-action input')!.click());
  await click("Approve");
  expect(hasProviderConsent("nws")).toBe(true); expect(hasProviderConsent("open_meteo")).toBe(false);
  expect(host.querySelector<HTMLInputElement>('.switch input')!.checked).toBe(false);
  expect(fetch).not.toHaveBeenCalled();
});
it("keeps entered location and credentials when secure credential storage fails", async () => {
  vi.spyOn(localApi, "localApiRequest").mockRejectedValue(new Error("Credential store unavailable"));
  await act(async () => root.render(<WeatherSettings/>));
  await enter(host.querySelector<HTMLInputElement>('input[autocomplete="postal-code"]')!, "78624");
  await enter(host.querySelector<HTMLSelectElement>('select')!, "visual_crossing");
  await enter(host.querySelector<HTMLInputElement>('input[type="password"]')!, "synthetic-key");
  await act(async () => host.querySelector<HTMLInputElement>('.consent-action input')!.click()); await click("Approve");
  await act(async () => host.querySelector<HTMLInputElement>('.switch input')!.click());
  const commit = vi.spyOn(productionDataPlatform, "runAtomic");
  await click("Save provider credential");
  expect(host.querySelector('[role="alert"]')?.textContent).toContain("Credential store unavailable");
  expect(host.querySelector<HTMLInputElement>('input[type="password"]')!.value).toBe("synthetic-key");
  expect(loadWeatherConfig().enabled).toBe(false); expect(commit).not.toHaveBeenCalled();
});

it("shows map and growing approvals at the point of use without making provider calls", async () => {
  const fetch = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("Unexpected provider request"));
  await act(async () => root.render(<OnboardingPage/>));
  const details = [...host.querySelectorAll("details")];
  const map = details.find(item=>item.querySelector("summary")?.textContent?.startsWith("Land Map"))!;
  const growing = details.find(item=>item.querySelector("summary")?.textContent?.startsWith("Growing location"))!;
  expect(map.textContent).toContain("U.S. Census geocoder"); expect(map.textContent).toContain("USGS imagery");
  expect(growing.textContent).toContain("Open-Meteo"); expect(growing.textContent).toContain("USDA hardiness zones");
  await enter(growing.querySelector("select")!, "7b"); await settle();
  expect(loadHomesteadProfile().hardinessZone).toBe("7b"); expect(fetch).not.toHaveBeenCalled();
  expect([...host.querySelectorAll("button")].some(button=>/Save profile|Save settings/.test(button.textContent || ""))).toBe(false);
});

it("makes optional Homeschool reachable through the module settings and retains the saved choice", async () => {
  await act(async () => root.render(<OnboardingPage/>));
  const choice=[...host.querySelectorAll<HTMLLabelElement>(".settings-module")].find(label=>label.querySelector("b")?.textContent==="Homeschool");
  expect(choice).toBeTruthy();
  await act(async()=>choice!.querySelector<HTMLInputElement>("input")!.click()); await settle();
  expect(getModuleState("module.homeschool").enabled).toBe(true);
  expect(getCapabilityState("capability.homeschool-planning").enabled).toBe(true);
  await act(async()=>choice!.querySelector<HTMLInputElement>("input")!.click()); await settle();
  expect(getModuleState("module.homeschool").enabled).toBe(false);
  expect(getCapabilityState("capability.homeschool-planning").enabled).toBe(false);
});
