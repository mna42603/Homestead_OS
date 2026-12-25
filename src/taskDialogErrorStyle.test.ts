import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("task dialog error styling", () => {
  it("keeps modal form errors readable and scalable instead of inheriting muted paragraph styles", () => {
    const css = readFileSync("src/styles.css", "utf8");
    expect(css).toContain(".modal>p:not(.form-error){font-size:13px;color:#78837e;margin:0 0 23px}");
    expect(css).toContain(".modal .form-error{color:#9b3e2c;background:#f9e7e2;font-size:.875rem;line-height:1.45}");
    expect(css).not.toContain(".modal>p{font-size:13px;color:#78837e");
  });
});
