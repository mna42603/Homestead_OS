import { CalendarDays } from "lucide-react";
import type { CalendarEvent } from "./eventRepository";
import { category } from "./categories";
import { assertDateOnly } from "./canonicalValues";
import "./overviewEvents.css";

export function overviewEventDate(value: string): string {
  try {
    const safe = assertDateOnly(value);
    return new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }).format(new Date(safe + "T12:00:00Z"));
  } catch { return value || "Date not set"; }
}
export function overviewEventTime(event: Pick<CalendarEvent, "allDay" | "startTime">): string {
  if (event.allDay) return "All day";
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(event.startTime)) return event.startTime || "Time not set";
  return new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit", timeZone: "UTC" }).format(new Date("2000-01-01T" + event.startTime + ":00Z"));
}
export function OverviewEventCard({ event }: { event: CalendarEvent }) {
  return <article className="overview-event">
    <CalendarDays aria-hidden="true" />
    <div className="overview-event-content"><h3>{event.title}</h3><p><time dateTime={event.startDate}>{overviewEventDate(event.startDate)}</time><span> · {overviewEventTime(event)}</span></p></div>
    <span className="overview-event-category">{category(event.categoryId).label}</span>
  </article>;
}
