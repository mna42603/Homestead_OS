import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync(new URL("./App.tsx", import.meta.url), "utf8");

describe("quick task composer dialog semantics", () => {
  it("labels the composer dialog and its dedicated close control", () => {
    expect(source).toContain('aria-label="Add task"');
    expect(source).toContain('role="dialog"');
    expect(source).toContain('aria-labelledby="quick-task-composer-title"');
    expect(source).toContain('aria-label="Close quick task composer"');
    expect(source).toContain('<h2 id="quick-task-composer-title">What needs doing?</h2>');
  });
});
