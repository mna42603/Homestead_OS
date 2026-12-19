import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const stylesheet = readFileSync(new URL("./calendar.css", import.meta.url), "utf8");

describe("Calendar mobile typography contract", () => {
  it("keeps calendar controls and schedule context readable on phones", () => {
    expect(stylesheet).toContain(".calendar-page .calendar-filters button,.calendar-page .calendar-filters select,.calendar-page .calendar-filters label{font-size:15px;line-height:1.35}");
    expect(stylesheet).toContain(".calendar-page .calendar-toolbar button{font-size:15px;line-height:1.35}");
    expect(stylesheet).toContain(".calendar-day header{height:auto;background:transparent;position:static;top:auto;z-index:auto}");
    expect(stylesheet).toContain(".calendar-page .calendar-item small,.calendar-page .module-feed button small,.calendar-page .leaderboard p,.calendar-page .module-feed p,.calendar-page .make-task small{font-size:15px;line-height:1.45}");
  });
});
