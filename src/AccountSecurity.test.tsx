// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ confirmAccountPassword: vi.fn(), localApiRequest: vi.fn() }));
vi.mock("./userAccounts", () => mocks);
import { AccountSecurity } from "./AccountSecurity";
const owner = { id: "owner:one", display_name: "Synthetic Owner", role: "owner" } as any;
beforeEach(() => { mocks.confirmAccountPassword.mockReset().mockResolvedValue({}); mocks.localApiRequest.mockReset().mockResolvedValue(undefined); (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true; });
it("confirms the acting owner's password before recovery and clears password fields", async () => {
  const host = document.createElement("div"), root = createRoot(host), refreshed = vi.fn().mockResolvedValue(undefined);
  try {
    await act(async () => root.render(<AccountSecurity account={owner} accounts={[owner, { ...owner, id: "owner:two", display_name: "Other owner" }]} available refreshed={refreshed} />));
    const select = host.querySelector("select")!;
    await act(async () => { select.value = "owner:two"; select.dispatchEvent(new Event("change", { bubbles: true })); });
    const inputs = [...host.querySelectorAll("input")];
    await act(async () => { for (const [index, input] of inputs.entries()) { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, index ? "Synthetic-new-password" : "Synthetic-current-password"); input.dispatchEvent(new Event("input", { bubbles: true })); } });
    await act(async () => host.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
    expect(mocks.confirmAccountPassword).toHaveBeenCalledWith("Synthetic-current-password");
    expect(mocks.localApiRequest).toHaveBeenCalledWith("/api/auth/users/owner%3Atwo/recover", expect.objectContaining({ method: "POST" }));
    expect(mocks.confirmAccountPassword.mock.invocationCallOrder[0]).toBeLessThan(mocks.localApiRequest.mock.invocationCallOrder[0]);
    expect(inputs.every(input => input.value === "")).toBe(true);
    expect(refreshed).toHaveBeenCalledOnce();
  } finally { await act(async () => root.unmount()); }
});
