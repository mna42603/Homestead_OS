import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const stylesheet = readFileSync(new URL("./styles.css", import.meta.url), "utf8");

describe("Page label mobile typography contract", () => {
  it("keeps eyebrow labels readable on phones", () => {
    expect(stylesheet).toContain(".eyebrow{font-size:15px;line-height:1.35}");
  });
});
