import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const styles = readFileSync(new URL("./styles.css", import.meta.url), "utf8");
const settingsStyles = readFileSync(new URL("./settingsWorkflows.css", import.meta.url), "utf8");

describe("mobile Settings typography contract", () => {
  it("keeps page and readiness guidance at a readable mobile size", () => {
    expect(styles).toContain("@media(max-width:680px){.page-title p{font-size:15px;line-height:1.45}}");
    expect(settingsStyles).toContain(".settings-readiness-open small,.module-settings-header p");
    expect(settingsStyles).toContain("font-size:15px;line-height:1.45");
    expect(settingsStyles).toContain(".settings-readiness-open strong{font-size:15px;line-height:1.35}");
  });
});
