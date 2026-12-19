import { getCapabilityState } from "./settingsRegistry";

export const calendarWeekStartDays = ["saturday", "sunday", "monday", "tuesday", "wednesday", "thursday", "friday"] as const;
export type CalendarWeekStartDay = typeof calendarWeekStartDays[number];

const dayIndex: Record<CalendarWeekStartDay, number> = { sunday: 0, monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6 };

export function isCalendarWeekStartDay(value: unknown): value is CalendarWeekStartDay {
  return typeof value === "string" && (calendarWeekStartDays as readonly string[]).includes(value);
}

export function configuredCalendarWeekStart(storage: Pick<Storage, "getItem" | "setItem"> = localStorage): CalendarWeekStartDay {
  const value = getCapabilityState("capability.calendar-week-start", storage).value;
  return isCalendarWeekStartDay(value) ? value : "monday";
}

export function startOfCalendarWeek(date: Date, weekStart: CalendarWeekStartDay): Date {
  const next = new Date(date);
  next.setHours(0, 0, 0, 0);
  next.setDate(next.getDate() - ((next.getDay() - dayIndex[weekStart] + 7) % 7));
  return next;
}

export function calendarWeekDays(date: Date, weekStart: CalendarWeekStartDay): Date[] {
  const start = startOfCalendarWeek(date, weekStart);
  return Array.from({ length: 7 }, (_, index) => {
    const day = new Date(start);
    day.setDate(day.getDate() + index);
    return day;
  });
}