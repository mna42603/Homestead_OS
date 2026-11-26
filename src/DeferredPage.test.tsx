// @vitest-environment jsdom
import React, { act, lazy } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { DeferredPage } from "./DeferredPage";
import { productionDataPlatform } from "./dataPlatformRuntime";

it("does not mount an editable page until its records are ready", async () => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  let release!: () => void;
  let ready = false;
  const pending = new Promise<void>(resolve => { release = () => { ready = true; resolve(); }; });
  const gate = vi.spyOn(productionDataPlatform, "requireOwners").mockImplementation(owners => {
    if (owners.includes("garden") && !ready) throw pending;
  });
  const mounted = vi.fn();
  function Editor() { mounted(); return <button>Save planting</button>; }
  const host = document.createElement("div"), root = createRoot(host);
  try {
    await act(async () => root.render(<><nav>Tasks and Calendar</nav><DeferredPage owners={["garden"]}><Editor /></DeferredPage></>));
    expect(host.textContent).toContain("Tasks and Calendar");
    expect(host.textContent).toContain("Opening this page");
    expect(mounted).not.toHaveBeenCalled();
    expect(host.querySelector("button")).toBeNull();
    await act(async () => release());
    expect(host.textContent).toContain("Save planting");
  } finally { await act(async () => root.unmount()); gate.mockRestore(); }
});
it("keeps navigation outside the loading page and offers recovery after a failed download", async () => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  let fail!: (error: Error) => void;
  const Page = lazy(() => new Promise<{default: React.ComponentType}>(() => {}).catch(() => ({default: () => null})));
  const FailingPage = lazy(() => new Promise<{default: React.ComponentType}>((_resolve, reject) => { fail = reject; }));
  const host = document.createElement("div"), root = createRoot(host);
  const errors = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    await act(async () => root.render(<><nav>Tasks and Calendar</nav><DeferredPage><Page /></DeferredPage></>));
    expect(host.textContent).toContain("Tasks and Calendar");
    expect(host.textContent).toContain("Opening this page");
    await act(async () => root.render(<><nav>Tasks and Calendar</nav><DeferredPage><FailingPage /></DeferredPage></>));
    await act(async () => fail(new Error("Connection lost")));
    expect(host.textContent).toContain("This page could not open");
    expect(host.textContent).toContain("Reload page");
    expect(host.textContent).toContain("Tasks and Calendar");
  } finally { await act(async () => root.unmount()); errors.mockRestore(); }
});
