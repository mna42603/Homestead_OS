import { describe, expect, it } from "vitest";
import { calendarWeekDays, calendarWeekStartDays, startOfCalendarWeek } from "./calendarWeek";

const iso = (value: Date) => value.toISOString().slice(0, 10);

describe("calendar week boundaries", () => {
  it("supports every named first day without changing the input date", () => {
    const date = new Date("2026-01-07T12:00:00");
    const expected = { saturday: "2026-01-03", sunday: "2026-01-04", monday: "2026-01-05", tuesday: "2026-01-06", wednesday: "2026-01-07", thursday: "2026-01-01", friday: "2026-01-02" } as const;
    for (const day of calendarWeekStartDays) expect(iso(startOfCalendarWeek(date, day))).toBe(expected[day]);
    expect(iso(date)).toBe("2026-01-07");
  });

  it("keeps a seven-day local range across a year boundary", () => {
    const days = calendarWeekDays(new Date("2026-01-01T12:00:00"), "monday");
    expect(days.map(iso)).toEqual(["2025-12-29", "2025-12-30", "2025-12-31", "2026-01-01", "2026-01-02", "2026-01-03", "2026-01-04"]);
  });
});