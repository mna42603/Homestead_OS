import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const stylesheet = readFileSync(new URL("./property.css", import.meta.url), "utf8");

describe("Asset workspace mobile typography contract", () => {
  it("keeps restricted asset labels, context, and controls readable on phones", () => {
    expect(stylesheet).toContain(".asset-workspace header{height:auto;background:transparent;border:0;padding:0;position:static;top:auto;z-index:auto}");
    expect(stylesheet).toContain(".asset-workspace>header p,.asset-workspace label,.asset-list>button,.asset-list small,.asset-detail dd,.asset-financial dd,.asset-placeholders span,.asset-message{font-size:15px;line-height:1.45}");
    expect(stylesheet).toContain(".asset-workspace input,.asset-workspace select,.asset-workspace textarea{min-width:0;min-height:44px;font-size:16px}");
  });
});
