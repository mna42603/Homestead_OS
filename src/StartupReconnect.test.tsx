// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { StartupReconnect } from "./StartupReconnect";
import { SETTINGS_STORAGE_KEY, initializeSettingsAuthority } from "./settingsRegistry";
import { productionDataPlatform } from "./dataPlatformRuntime";

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear();
  sessionStorage.clear();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  productionDataPlatform.state = "compatibility";
  productionDataPlatform.compatibilityFallback = false;
  await act(async () => root.unmount());
  document.body.innerHTML = "";
  vi.useRealTimers();
});

it("shows a calm retry action and does not write default settings while reconnecting", async () => {
  sessionStorage.setItem("hearthland.auth.account.v1", JSON.stringify({ id: "owner:sample", role: "owner" }));
  productionDataPlatform.state = "blocked";
  const retry = vi.fn().mockResolvedValue(undefined);
  await act(async () => root.render(<StartupReconnect retry={retry} />));
  expect(host.textContent).toContain("Reconnecting");
  expect(host.textContent).toContain("Saved settings and records stay on this computer");
  const button = [...host.querySelectorAll("button")].find((item) => item.textContent === "Retry");
  expect(button).toBeTruthy();
  expect(button!.getBoundingClientRect().height === 0 || button!.getBoundingClientRect().height >= 44).toBe(true);
  expect(localStorage.getItem(SETTINGS_STORAGE_KEY)).toBeNull();
  expect(() => initializeSettingsAuthority(localStorage)).toThrow(/still loading/);
  await act(async () => button!.click());
  expect(retry).toHaveBeenCalledOnce();
});
