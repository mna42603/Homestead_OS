import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const stylesheet = readFileSync(new URL("./demo.css", import.meta.url), "utf8");

describe("demo mobile fixed surfaces", () => {
  it("keeps feedback controls above the fixed mobile navigation", () => {
    expect(stylesheet).toContain(".demo-feedback-button,\n  .feedback-selection-toolbar {\n    bottom: calc(148px + env(safe-area-inset-bottom, 0px));\n  }");
  });
});
