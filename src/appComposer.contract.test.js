import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync(new URL("./App.tsx", import.meta.url), "utf8");

describe("Overview quick-create chooser semantics", () => {
  it("keeps Task and Event distinct before either record is created", () => {
    expect(source).toContain('aria-label="Create task or event"');
    expect(source).toContain('id="quick-create-choice-title"');
    expect(source).toContain("Work that needs to be completed");
    expect(source).toContain("Something scheduled to happen");
    expect(source).toContain("Create task");
    expect(source).toContain("Create event");
    expect(source).toContain('role="dialog"');
    expect(source).toContain("quick-task-composer-title");
    expect(source).toContain("quick-event-composer-title");
    expect(source).toContain('aria-label="Close quick create"');
    expect(source).toContain('<h2 id="quick-task-composer-title">What needs doing?</h2>');
  });
});