import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const stylesheet = readFileSync(new URL("./landMap.css", import.meta.url), "utf8");

describe("Location directory header contract", () => {
  it("does not inherit the shell sticky header behavior", () => {
    expect(stylesheet).toContain(".location-directory header{height:auto;background:transparent;border:0;padding:0;position:static;top:auto;z-index:auto}");
  });
});
