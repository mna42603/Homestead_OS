import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const stylesheet = readFileSync(new URL("./styles.css", import.meta.url), "utf8");

describe("task and calendar dialog mobile typography", () => {
  it("keeps form labels, record facts, participant context, and task history at the mobile readability floor", () => {
    expect(stylesheet).toContain(".field-work-panel>header{display:flex;align-items:flex-start;justify-content:space-between;gap:10px;height:auto;background:transparent;border:0;padding:0;position:static;top:auto;z-index:auto}");
    expect(stylesheet).toContain(".task-form .form-grid>label,.event-form .form-grid>label,.record-detail dt,.record-detail dd,.participant-selector legend,.participant-selector label,.participant-selector small,.task-form-advanced>p,.event-form-advanced>p,.task-history b,.task-history small{font-size:15px;line-height:1.45}");
    expect(stylesheet).toContain(".task-form .form-grid>label>small,.event-form .form-grid>label>small{font-size:15px;line-height:1.45}");
    expect(stylesheet).toContain(".task-field-required,.task-field-optional{font-size:13px;line-height:1.35}.task-state{font-size:15px;line-height:1.35}");
    expect(stylesheet).toContain(".maintenance-overview article header{display:flex;justify-content:space-between;gap:7px;height:auto;background:transparent;border:0;padding:0;position:static;top:auto;z-index:auto}");
  });
});
