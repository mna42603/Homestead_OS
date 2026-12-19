import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("Garden modal viewport constraints", () => {
  it("keeps the close action in the viewport when a mobile form is taller than the screen", () => {
    const stylesheet = readFileSync(new URL("./gardenModalViewport.css", import.meta.url), "utf8");
    const entrypoint = readFileSync(new URL("./applicationStartup.tsx", import.meta.url), "utf8");

    expect(stylesheet).toContain("align-items: flex-start !important");
    expect(stylesheet).toContain("max-height: calc(100vh - 32px)");
    expect(stylesheet).toContain("overflow-y: auto");
    expect(stylesheet).toContain("min-height: 0");
    expect(entrypoint).toContain('import "./gardenModalViewport.css";');
  });
});
