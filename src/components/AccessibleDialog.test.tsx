// @vitest-environment jsdom
import React, { act, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AccessibleDialog } from "./AccessibleDialog";

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

function NestedDialogs() {
  const [outerOpen, setOuterOpen] = useState(false);
  const [innerOpen, setInnerOpen] = useState(false);
  const openerRef = useRef<HTMLButtonElement>(null);
  return <><button ref={openerRef} onClick={() => setOuterOpen(true)}>Open outer</button>{outerOpen && <AccessibleDialog titleId="outer-dialog-title" onClose={() => setOuterOpen(false)}><h2 id="outer-dialog-title">Outer dialog</h2><button onClick={() => setInnerOpen(true)}>Open inner</button>{innerOpen && <AccessibleDialog titleId="inner-dialog-title" onClose={() => setInnerOpen(false)}><h2 id="inner-dialog-title">Inner dialog</h2><button>Inner action</button></AccessibleDialog>}</AccessibleDialog>}</>;
}

beforeEach(() => {
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  document.body.innerHTML = "";
  document.body.style.overflow = "";
  host = document.createElement("div");
  host.id = "root";
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => root.unmount());

describe("shared modal lifecycle", () => {
  it("keeps the outer dialog active while Escape closes only the nested top layer", async () => {
    await act(async () => root.render(<NestedDialogs />));
    const opener = host.querySelector<HTMLButtonElement>("button")!;
    opener.focus();
    await act(async () => { opener.click(); await new Promise((resolve) => setTimeout(resolve, 0)); });
    expect(document.body.style.overflow).toBe("hidden");
    expect(host.inert).toBe(true);
    const innerTrigger = [...document.body.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent === "Open inner")!;
    await act(async () => { innerTrigger.click(); await new Promise((resolve) => setTimeout(resolve, 0)); });
    expect(document.getElementById("inner-dialog-title")).not.toBeNull();

    await act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); await new Promise((resolve) => setTimeout(resolve, 0)); });
    expect(document.getElementById("inner-dialog-title")).toBeNull();
    expect(document.getElementById("outer-dialog-title")).not.toBeNull();
    expect(document.body.style.overflow).toBe("hidden");
    expect(host.inert).toBe(true);

    await act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); await new Promise((resolve) => setTimeout(resolve, 0)); });
    expect(document.getElementById("outer-dialog-title")).toBeNull();
    expect(document.body.style.overflow).toBe("");
    expect(host.inert).toBe(false);
    expect(document.activeElement).toBe(opener);
  });
});