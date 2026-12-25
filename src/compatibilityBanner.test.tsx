// @vitest-environment jsdom

import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { App } from "./App";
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
  productionDataPlatform.compatibilityFallback = false;
  productionDataPlatform.state = "compatibility";
  await act(async () => root.unmount());
  document.body.innerHTML = "";
});

describe("compatibility fallback banner", () => {
  it("states that fallback edits are browser-only and not saved to the farm database", async () => {
    productionDataPlatform.fallbackToCompatibility("Failed to fetch", localStorage);
    await act(async () => root.render(<App />));
    expect(document.body.textContent).toContain("Browser-only compatibility mode");
    expect(document.body.textContent).toContain("not saved to the farm database");
  });
});
