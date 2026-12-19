import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const stylesheet = readFileSync(new URL("./backupOperations.css", import.meta.url), "utf8");

describe("Backup operations mobile typography contract", () => {
  it("keeps local health, retention, maintenance, and support actions readable on phones", () => {
    expect(stylesheet).toContain(".operations-panel .health-summary,.operations-panel .maintenance-preview,.operations-panel .policy-list small,.operations-panel .maintenance-preview small{font-size:15px;line-height:1.45}");
    expect(stylesheet).toContain(".operations-panel button{min-height:44px;font-size:15px;line-height:1.35}");
  });
});
