import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const setupPage = readFileSync(new URL("./SetupPage.tsx", import.meta.url), "utf8");

describe("Setup navigation accessibility contract", () => {
  it("names icon-only mobile destinations and exposes the selected route", () => {
    expect(setupPage).toContain('aria-label={item.label} aria-current={tab===item.id ? "page" : undefined}');
  });
});
