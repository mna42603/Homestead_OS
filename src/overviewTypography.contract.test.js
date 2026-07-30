import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const stylesheet = readFileSync(new URL("./styles.css", import.meta.url), "utf8");

describe("Overview mobile typography contract", () => {
  it("keeps module helper and local-data text above the legacy microtype size", () => {
    expect(stylesheet).toContain(".module-card p,.privacy-note{font-size:13px;line-height:1.4}");
  });
});
