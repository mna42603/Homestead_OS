import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const stylesheet = readFileSync(new URL("./membershipManagement.css", import.meta.url), "utf8");

describe("Membership Management mobile typography contract", () => {
  it("keeps identity guidance, membership fields, and audit context readable on phones", () => {
    expect(stylesheet).toContain(".membership-heading p,.identity-outage p,.account-service-banner p,.membership-actions label,.management-form label,.role-editor,.participant-row small,.participant-row strong,.detail-status span,.permission-editor small,.relationship-list small,.audit-list span,.audit-list time,.membership-message{font-size:15px;line-height:1.45}");
    expect(stylesheet).toContain(".membership-actions input,.membership-actions select,.management-form input,.management-form select,.role-editor select,.permission-editor select{font-size:16px;line-height:1.35}");
    expect(stylesheet).toContain(".membership-actions button,.management-buttons button,.permission-editor button{min-height:44px;font-size:15px;line-height:1.35}");
  });
});
