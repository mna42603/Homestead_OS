import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const stylesheet = readFileSync(new URL("./userAccounts.css", import.meta.url), "utf8");

describe("User Accounts mobile typography contract", () => {
  it("keeps account guidance, cards, roles, permissions, and forms readable on phones", () => {
    expect(stylesheet).toContain(".account-state p,.account-state small,.account-auth-card p,.account-auth-card label,.account-error,.users-summary p,.signed-in b,.signed-in small,.signed-in button,.account-message,.user-card h3,.user-card p,.user-card small,.permission-pills i,.role-options b,.role-options small,.account-form-grid label,.module-permissions legend,.module-permissions>p,.module-permissions label,.account-form-intro,.account-form-grid label>small,.account-profile-details>p{font-size:15px;line-height:1.45}");
    expect(stylesheet).toContain(".account-auth-card input,.account-form-grid input,.account-form-grid select{font-size:16px;line-height:1.35}");
    expect(stylesheet).toContain(".role-options button{min-height:52px;font-size:15px;line-height:1.35}");
  });
});
