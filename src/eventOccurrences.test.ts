import { describe, expect, it } from "vitest";
import { eventOccurrenceDates, occurrenceEndDate } from "./eventOccurrences";

describe("calendar event series projection", () => {
  it("shows the next weekly occurrence without duplicating the saved event", () => {
    const event = { startDate: "2026-09-17", recurrence: "weekly" as const };
    expect(eventOccurrenceDates(event, "2026-09-21", "2026-09-27")).toEqual(["2026-09-24"]);
    expect(event.startDate).toBe("2026-09-17");
  });
  it("anchors monthly dates through short and leap months", () => {
    expect(eventOccurrenceDates({ startDate: "2028-01-31", recurrence: "monthly" }, "2028-02-01", "2028-03-31")).toEqual(["2028-02-29", "2028-03-31"]);
  });
  it("honors custom days and visible boundaries across DST", () => {
    expect(eventOccurrenceDates({ startDate: "2026-03-06", recurrence: "interval", recurrenceIntervalDays: 3 }, "2026-03-08", "2026-03-15")).toEqual(["2026-03-09", "2026-03-12", "2026-03-15"]);
    expect(eventOccurrenceDates({ startDate: "2000-01-01", recurrence: "daily" }, "2026-09-17", "2026-09-18")).toEqual(["2026-09-17", "2026-09-18"]);
  });
  it("does not repeat standalone events or loop on malformed dates and intervals", () => {
    expect(eventOccurrenceDates({ startDate: "2026-09-17", recurrence: "none" }, "2026-09-21", "2026-09-27")).toEqual([]);
    expect(eventOccurrenceDates({ startDate: "bad", recurrence: "daily" }, "2026-09-21", "2026-09-27")).toEqual([]);
    expect(eventOccurrenceDates({ startDate: "2026-09-17", recurrence: "interval", recurrenceIntervalDays: 0 }, "2026-09-21", "2026-09-27")).toEqual([]);
  });
  it("preserves a multi-day occurrence duration", () => {
    expect(occurrenceEndDate({ startDate: "2026-09-17", endDate: "2026-09-19" }, "2026-09-24")).toBe("2026-09-26");
  });
});
