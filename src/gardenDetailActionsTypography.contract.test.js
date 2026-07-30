import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const stylesheet = readFileSync(new URL("./gardenDetailActions.css", import.meta.url), "utf8");

describe("Garden detail mobile typography contract", () => {
  it("keeps copy, growing-choice, and area actions readable on phones", () => {
    expect(stylesheet).toContain(".garden-page .copy-dialog>label{font-size:15px;line-height:1.45}");
    expect(stylesheet).toContain(".garden-page .copy-dialog>label input{font-size:16px;line-height:1.35}");
    expect(stylesheet).toContain(".garden-page .garden-modal .category-choices button,.garden-page .garden-modal .type-choices button,.garden-page .area-actions button{font-size:15px;line-height:1.35}");
  });
});
