import type { CalendarEvent } from "./eventRepository";
import { addDateOnly, assertDateOnly } from "./canonicalValues";
import { nextOccurrence } from "./scheduling";

const daysBetween = (start: string, end: string) => (Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86400000;

// Project a series into the visible date range without creating duplicate records.
export function eventOccurrenceDates(event: Pick<CalendarEvent, "startDate" | "recurrence" | "recurrenceIntervalDays">, from: string, through: string): string[] {
  try { assertDateOnly(event.startDate); assertDateOnly(from); assertDateOnly(through); } catch { return []; }
  if (through < from || event.startDate > through) return [];
  if (event.recurrence === "none") return event.startDate >= from ? [event.startDate] : [];
  const interval = event.recurrenceIntervalDays ?? 1;
  if (event.recurrence === "interval" && (!Number.isSafeInteger(interval) || interval < 1)) return [];
  let date = event.startDate;
  const step = event.recurrence === "daily" ? 1 : event.recurrence === "weekly" ? 7 : event.recurrence === "interval" ? interval : null;
  if (step && date < from) date = addDateOnly(date, Math.ceil(daysBetween(date, from) / step) * step);
  const anchor = Number(event.startDate.slice(8));
  const dates: string[] = [];
  while (date <= through) {
    if (date >= from) dates.push(date);
    const next = nextOccurrence(date, event.recurrence, anchor, interval);
    if (next <= date) break;
    date = next;
  }
  return dates;
}

export function occurrenceEndDate(event: Pick<CalendarEvent, "startDate" | "endDate">, occurrence: string): string {
  if (!event.endDate) return "";
  try {
    assertDateOnly(event.startDate); assertDateOnly(event.endDate);
    return addDateOnly(occurrence, daysBetween(event.startDate, event.endDate));
  } catch { return event.endDate; }
}
