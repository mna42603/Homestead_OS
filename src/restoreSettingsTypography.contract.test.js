import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const stylesheet = readFileSync(new URL("./restoreSettings.css", import.meta.url), "utf8");

describe("Restore Settings mobile typography contract", () => {
  it("keeps restore plans, safety warnings, reports, and actions readable on phones", () => {
    expect(stylesheet).toContain(".restore-preview,.restore-warning,.restore-reports small{font-size:15px;line-height:1.45}");
    expect(stylesheet).toContain(".restore-panel button{min-height:44px;font-size:15px;line-height:1.35}");
  });
});
