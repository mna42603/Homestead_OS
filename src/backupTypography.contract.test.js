import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const stylesheet = readFileSync(new URL("./backupSettings.css", import.meta.url), "utf8");

describe("Backup Settings mobile typography contract", () => {
  it("keeps user-facing labels, helper copy, and recovery status readable on phones", () => {
    expect(stylesheet).toContain(".backup-settings .backup-heading p");
    expect(stylesheet).toContain(".backup-settings .form-error{font-size:15px;line-height:1.45}");
  });
});
