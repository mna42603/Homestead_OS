import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const stylesheet = readFileSync(new URL("./styles.css", import.meta.url), "utf8");

describe("Task filter mobile typography contract", () => {
  it("keeps filter controls readable when they wrap on phones", () => {
    expect(stylesheet).toContain(".todo-page .task-filterbar button,.todo-page .task-filterbar select,.todo-page .task-filterbar label{font-size:15px;line-height:1.35}");
    expect(stylesheet).toContain(".todo-page .task-open small{font-size:15px;line-height:1.45}");
  });
});
