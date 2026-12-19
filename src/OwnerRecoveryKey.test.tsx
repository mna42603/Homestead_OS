// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ confirmAccountPassword: vi.fn(), localApiRequest: vi.fn() }));
vi.mock("./userAccounts", () => mocks);
import { OwnerRecoveryKey, RecoverOwnerForm } from "./OwnerRecoveryKey";
beforeEach(() => {
  mocks.confirmAccountPassword.mockReset().mockResolvedValue({});
  mocks.localApiRequest.mockReset().mockImplementation((_path, options) => Promise.resolve(options?.method === "POST" ? { recovery_key: "synthetic-key" } : { configured: false }));
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear(); sessionStorage.clear();
});
async function fill(input: HTMLInputElement, value: string) {
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value); input.dispatchEvent(new Event("input", { bubbles: true })); });
}
it("requires password confirmation, shows the key once, and never saves it in browser storage", async () => {
  const host=document.createElement("div"), root=createRoot(host);
  try {
    await act(async () => root.render(<OwnerRecoveryKey available />));
    await fill(host.querySelector("input")!, "current-password");
    await act(async () => host.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles:true,cancelable:true })));
    expect(mocks.confirmAccountPassword).toHaveBeenCalledWith("current-password");
    expect(host.querySelector("textarea")?.value).toBe("synthetic-key");
    expect(localStorage.length + sessionStorage.length).toBe(0);
    await act(async () => host.querySelector("button")!.click());
    expect(host.querySelector("textarea")).toBeNull();
    expect(host.querySelector("input")!.value).toBe("");
  } finally { await act(async () => root.unmount()); }
});
it("does not issue a key after failed elevation and clears the password", async () => {
  mocks.confirmAccountPassword.mockRejectedValue(new Error("Password confirmation failed."));
  const host=document.createElement("div"), root=createRoot(host);
  try {
    await act(async () => root.render(<OwnerRecoveryKey available />));
    await fill(host.querySelector("input")!, "wrong-password");
    await act(async () => host.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles:true,cancelable:true })));
    expect(mocks.localApiRequest).not.toHaveBeenCalledWith("/api/auth/recovery-key", {method:"POST"});
    expect(host.textContent).toContain("Password confirmation failed");
    expect(host.querySelector("input")!.value).toBe("");
  } finally { await act(async () => root.unmount()); }
});
it("checks matching passwords, clears secrets after recovery, and returns to normal sign-in", async () => {
  const host=document.createElement("div"), root=createRoot(host);
  try {
    await act(async () => root.render(<RecoverOwnerForm />));
    await act(async () => host.querySelector("button")!.click());
    const inputs=[...host.querySelectorAll("input")];
    for (const [index,value] of ["owner","synthetic-key","new-password","mismatch"].entries()) await fill(inputs[index],value);
    await act(async () => host.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles:true,cancelable:true })));
    expect(mocks.localApiRequest).not.toHaveBeenCalled();
    expect(host.textContent).toContain("do not match");
    await fill(inputs[3],"new-password");
    await act(async () => host.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles:true,cancelable:true })));
    expect(mocks.localApiRequest).toHaveBeenCalledWith("/api/auth/recover-with-key", {method:"POST",body:JSON.stringify({username:"owner",recovery_key:"synthetic-key",new_password:"new-password"})});
    expect(inputs.slice(1).every(input => input.value === "")).toBe(true);
    expect(host.textContent).toContain("Sign in above");
  } finally { await act(async () => root.unmount()); }
});
