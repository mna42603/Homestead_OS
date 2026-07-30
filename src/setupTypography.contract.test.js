import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const stylesheet = readFileSync(new URL("./setupPage.css", import.meta.url), "utf8");

describe("Network setup mobile typography contract", () => {
  it("keeps recommendation labels and connectivity guidance readable on phones", () => {
    expect(stylesheet).toContain(".network-option span,.network-option p,.tailscale-guide li,.tailscale-guide p{font-size:15px;line-height:1.45}");
  });
});
