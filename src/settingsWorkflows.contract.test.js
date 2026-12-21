import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const stylesheet = readFileSync(new URL("./settingsWorkflows.css", import.meta.url), "utf8");

describe("module Settings responsive layout contract", () => {
  it("allows readiness and deep-linked configuration panels to shrink within a phone viewport", () => {
    expect(stylesheet).toContain(".settings-workflows>*{min-width:0}");
    expect(stylesheet).toContain(".module-settings-tabs{margin-inline:0}");
    expect(stylesheet).toContain(".settings-workflows .setup-save{align-items:stretch;flex-direction:column;gap:.65rem}");
    expect(stylesheet).toContain(".settings-readiness-group h3{font-size:15px;line-height:1.35}");
    expect(stylesheet).toContain(".settings-readiness-cue{flex:none;color:var(--primary,#2f5d50);font-weight:700;white-space:nowrap}");
    expect(stylesheet).toContain(".module-settings-configuration h2:focus-visible");
    expect(stylesheet).toContain("scroll-margin-top:9.5rem");
    expect(stylesheet).toContain(".module-settings-configuration h2{scroll-margin-top:9.5rem}");
    expect(stylesheet).toContain(".settings-readiness-cue{font-size:0.95rem;line-height:1.35}");
  });
});
