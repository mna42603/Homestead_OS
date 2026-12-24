// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

const account = { id: "owner-1" };
const discardCachedFarm = vi.fn();
const start = vi.fn(async () => undefined);

vi.mock("./demo/appMode", () => ({ appRuntime: { isDemo: false, isHostedDemo: false } }));
vi.mock("./UserAccountsPage", () => ({ UserAccountsPage: () => <main>Sign in</main> }));
vi.mock("./App", () => ({ App: () => <main>Daily work</main> }));
vi.mock("./demo/DemoExperience", () => ({ DemoExperience: ({ children }: { children: React.ReactNode }) => children }));
vi.mock("./demo/demoNetwork", () => ({ installDemoNetworkIsolation: vi.fn() }));
vi.mock("./demo/demoStorage", () => ({ installDemoStorage: vi.fn() }));
vi.mock("./contextModel", () => ({ initializeContextAuthority: vi.fn(), activeFarmContextId: () => "farm:home" }));
vi.mock("./settingsRegistry", () => ({ initializeSettingsAuthority: vi.fn(), loadSettings: () => ({ capabilities: {} }), SETTINGS_STORAGE_KEY: "settings" }));
vi.mock("./userAccounts", () => ({ loadSessionAccount: () => account }));
vi.mock("./dataPlatformRuntime", () => ({ productionDataPlatform: { start, discardCachedFarm, flush: vi.fn() } }));
vi.mock("./localApi", () => ({ hasPendingLocalMutations: () => false }));
vi.mock("./startupCompatibility", () => ({ isTransientBackendFailure: () => false }));
vi.mock("./StartupRecovery", () => ({ StartupRecovery: () => null }));
vi.mock("./StartupReconnect", () => ({ StartupReconnect: () => null }));
vi.mock("./providerConsent", () => ({ migrateBrowserConsentsIfNeeded: async () => undefined, resetProviderConsentCache: vi.fn() }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
  account.id = "owner-1";
  discardCachedFarm.mockClear();
  start.mockClear();
  document.body.innerHTML = "";
});

it("clears cached farm records and reloads when the signed-in account changes", async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const reload = vi.fn();
  vi.stubGlobal("location", { ...window.location, reload, hash: "" });
  const { mountApplication } = await import("./applicationStartup");
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => { mountApplication(root); });
  await vi.waitFor(() => expect(host.textContent).toContain("Daily work"));
  account.id = "worker-2";
  await act(async () => { window.dispatchEvent(new Event("hearthland-auth-change")); });
  expect(discardCachedFarm).toHaveBeenCalledOnce();
  expect(host.textContent).toContain("Changing account");
  expect(reload).toHaveBeenCalledOnce();
  await act(async () => root.unmount());
});
