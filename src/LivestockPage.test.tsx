// @vitest-environment jsdom

import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { LivestockPage } from "./LivestockPage";
import { initializeContextAuthority } from "./contextModel";
import { initializeSettingsAuthority } from "./settingsRegistry";

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear();
  initializeContextAuthority(localStorage);
  initializeSettingsAuthority(localStorage);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  document.body.innerHTML = "";
});

describe("Livestock list-first workspace", () => {
  it("shows an onboarding card instead of a red error when no species are enabled", async () => {
    await act(async () => root.render(<LivestockPage />));
    expect(host.textContent).toContain("Choose livestock species to get started");
    expect(host.querySelector(".form-error")).toBeNull();
    expect(host.querySelector('a[href="#livestock/settings/species"]')).toBeTruthy();
    const records = [...host.querySelectorAll("h2")].find((heading) => heading.textContent === "Animal records");
    const groups = [...host.querySelectorAll("h2")].find((heading) => heading.textContent === "Groups and cohorts");
    expect(records && groups && (records.compareDocumentPosition(groups) & Node.DOCUMENT_POSITION_FOLLOWING)).toBeTruthy();
    expect(host.textContent).toContain("Add group");
    expect(host.textContent).toContain("Add individual");
  });
});
