// @vitest-environment jsdom

import React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { HelpTip } from "./GardenFormHelp";

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  root.unmount();
  document.body.innerHTML = "";
});

describe("garden help popovers", () => {
  it("dismisses an open help popover with Escape while keeping the trigger focused", async () => {
    await act(async () => root.render(<HelpTip label="Soil depth">Useful planting guidance.</HelpTip>));
    const trigger = host.querySelector<HTMLButtonElement>("button")!;
    trigger.focus();

    await act(async () => trigger.click());
    expect(host.querySelector('[role="note"]')?.textContent).toContain("Useful planting guidance.");
    expect(trigger.getAttribute("aria-expanded")).toBe("true");

    await act(async () => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    expect(host.querySelector('[role="note"]')).toBeNull();
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(trigger);
  });
});
