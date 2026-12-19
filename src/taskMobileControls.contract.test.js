import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const stylesheet = readFileSync(new URL("./styles.css", import.meta.url), "utf8");

describe("mobile task completion controls", () => {
  it("keeps Overview and Tasks completion actions at a 44px touch target", () => {
    expect(stylesheet).toContain("@media(max-width:620px){.chore{grid-template-columns:44px 7px 1fr}.chore>button,.todo-check{width:44px;height:44px;min-width:44px;min-height:44px}}");
  });
});
