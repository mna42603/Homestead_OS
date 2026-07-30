import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const stylesheet = readFileSync(new URL("./styles.css", import.meta.url), "utf8");

describe("Overview mobile typography contract", () => {
  it("keeps supporting text and module destinations readable on phones", () => {
    expect(stylesheet).toContain(".welcome p,.welcome span,.section-head p,.section-head a,.module-card h3,.module-card p,.privacy-note{font-size:15px;line-height:1.45}");
  });
});
