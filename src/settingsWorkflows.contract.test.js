import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const stylesheet = readFileSync(new URL("./settingsWorkflows.css", import.meta.url), "utf8");

describe("module Settings responsive layout contract", () => {
  it("allows readiness and deep-linked configuration panels to shrink within a phone viewport", () => {
    expect(stylesheet).toContain(".settings-workflows>*{min-width:0}");
    expect(stylesheet).toContain(".module-settings-tabs{margin-inline:0}");
    expect(stylesheet).toContain(".settings-workflows .setup-save{align-items:stretch;flex-direction:column;gap:.65rem}");
    expect(stylesheet).toContain(".settings-readiness-group h3{font-size:15px;line-height:1.35}");
  });
});
