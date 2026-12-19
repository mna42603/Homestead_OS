// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FarmLocationBrowser } from "./FarmLocationBrowser";
import { listLocations } from "./landModel";

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear();
  sessionStorage.clear();
  document.body.innerHTML = "";
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => { await act(async () => root.unmount()); });

describe("Farm location directory", () => {
  it("creates a logical location when the create form is submitted from its name field", async () => {
    await act(async () => root.render(<FarmLocationBrowser />));
    const form = host.querySelector<HTMLFormElement>(".location-create")!;
    const name = form.querySelector<HTMLInputElement>("input")!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(name, "Tool shed");
      name.dispatchEvent(new Event("input", { bubbles: true }));
    });

    await act(async () => form.requestSubmit());

    expect(listLocations({ includeArchived: true }).some((location) => location.name === "Tool shed")).toBe(true);
    expect(host.textContent).toContain("Logical location created.");
  });
});
