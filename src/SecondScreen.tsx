import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent } from "react";
import { ArrowLeft, ArrowRight, Check, Expand, Leaf, Plus, Sunset } from "lucide-react";
import type { Participant } from "./participants";
import { loadHomesteadProfile } from "./homesteadProfile";
import { DisplayWeather } from "./DisplayWeather";

export type ScreenItem = { key: string; kind: "task" | "event" | "info"; id: string; title: string; date: string; time: string; participantIds: string[]; done?: boolean; locationName?: string };
export const screenDate = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
type Props<T extends ScreenItem> = {
  days: Date[]; items: T[]; participants: Participant[]; person: string;
  onPerson: (id: string) => void; onWeek: (offset: number) => void; onToday: () => void;
  onOpen: (item: T, trigger: HTMLButtonElement) => void; onCreate: (event: MouseEvent<HTMLButtonElement>, date: string) => void;
  onExit: () => void; onFullScreen: () => void; fullScreen: boolean;
};

// Arrow keys move between visible controls, matching a directional remote.
function moveFocus(event: KeyboardEvent<HTMLElement>) {
  if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key) || event.altKey || event.ctrlKey || event.metaKey) return;
  const current = event.target;
  if (!(current instanceof HTMLButtonElement || current instanceof HTMLAnchorElement)) return;
  const source = current.getBoundingClientRect(), horizontal = ["ArrowLeft", "ArrowRight"].includes(event.key);
  const direction = ["ArrowLeft", "ArrowUp"].includes(event.key) ? -1 : 1;
  const candidates = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement | HTMLAnchorElement>("button:not(:disabled),a[href]"))
    .filter(el => el !== current && el.getBoundingClientRect().width > 0)
    .map(el => { const rect = el.getBoundingClientRect(); const dx = rect.x + rect.width / 2 - source.x - source.width / 2, dy = rect.y + rect.height / 2 - source.y - source.height / 2; return { el, forward: (horizontal ? dx : dy) * direction, side: Math.abs(horizontal ? dy : dx) }; })
    .filter(value => value.forward > 4).sort((a, b) => (a.forward + a.side * 3) - (b.forward + b.side * 3));
  if (candidates[0]) { event.preventDefault(); candidates[0].el.focus(); }
}

export function SecondScreen<T extends ScreenItem>({ days, items, participants, person, onPerson, onWeek, onToday, onOpen, onCreate, onExit, onFullScreen, fullScreen }: Props<T>) {
  const [now, setNow] = useState(() => new Date());
  const [selectedDay, setSelectedDay] = useState(() => screenDate(new Date()));
  const [listView, setListView] = useState("agenda");
  const [eventPage, setEventPage] = useState(0), [chorePage, setChorePage] = useState(0);
  const [pageSize, setPageSize] = useState(1);
  const dayLayout = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!dayLayout.current || typeof ResizeObserver === "undefined") return;
    const update = () => { if (dayLayout.current) setPageSize(Math.max(1, Math.floor((dayLayout.current.clientHeight - 140) / 90))); };
    const observer = new ResizeObserver(update); observer.observe(dayLayout.current); update();
    return () => observer.disconnect();
  }, []);
  const previousToday = useRef(screenDate(now));
  useEffect(() => {
    const date = screenDate(now);
    if (date !== previousToday.current) {
      if (selectedDay === previousToday.current) { setSelectedDay(date); onToday(); }
      previousToday.current = date;
    }
  }, [now, selectedDay, onToday]);
  useEffect(() => { const timer = window.setInterval(() => setNow(new Date()), 30_000); return () => window.clearInterval(timer); }, []);
  const today = screenDate(now), activeDay = days.find(day => screenDate(day) === selectedDay) ?? days[0];
  const activeDate = screenDate(activeDay);
  const dayItems = items.filter(item => item.date === activeDate && (!person || item.participantIds.includes(person))).sort((a, b) => a.time.localeCompare(b.time));
  const appointments = dayItems.filter(item => item.kind !== "task"), chores = dayItems.filter(item => item.kind === "task");
  useEffect(() => { setEventPage(0); setChorePage(0); }, [activeDate, person, pageSize]);
  const eventPages = Math.max(1, Math.ceil(appointments.length / pageSize)), chorePages = Math.max(1, Math.ceil(chores.length / pageSize));
  const currentEventPage = Math.min(eventPage, eventPages - 1), currentChorePage = Math.min(chorePage, chorePages - 1);
  const pager = (page: number, count: number, change: (page: number) => void, name: string) => count > 1 && <nav className="display-list-pager" aria-label={`${name} pages`}><button aria-label={`Previous ${name}`} disabled={page === 0} onClick={() => change(page - 1)}><ArrowLeft size={17}/></button><span>{page + 1} / {count}</span><button aria-label={`Next ${name}`} disabled={page + 1 === count} onClick={() => change(page + 1)}><ArrowRight size={17}/></button></nav>;
  const complete = chores.filter(item => item.done).length;
  const profile = loadHomesteadProfile();
  const greeting = now.getHours() < 12 ? "Good morning" : now.getHours() < 17 ? "Good afternoon" : "Good evening";
  const owner = (item: T) => participants.find(p => item.participantIds.includes(p.id));
  const goToday = () => { setSelectedDay(today); onToday(); };
  return <div className="second-screen" onKeyDown={moveFocus}>
    <aside className="display-home">
      <div className="display-clock"><time>{now.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}</time><span>Make room for what matters.</span></div>
      <div className="display-brand"><Leaf aria-hidden="true"/><span>{profile.name || "Our homestead"}</span></div>
      <div className="display-greeting"><span className="display-kicker">{greeting}</span><h1>A little more <br/>time together.</h1><p>{now.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}</p></div>
      <DisplayWeather now={now}/>
      <div className="display-home-actions"><button onClick={onFullScreen} aria-label={fullScreen ? "Exit full screen" : "Full screen"}><Expand size={19}/>{fullScreen ? "Window view" : "Full screen"}</button><button onClick={onExit}>Exit tablet view</button></div>
    </aside>
    <section className="display-planner" aria-label="Household display">
      <header className="display-heading"><div><span className="display-kicker">The rhythm of home</span><h2>{days[0].toLocaleDateString(undefined, { month: "long", year: "numeric" })}</h2></div><button className="display-add" onClick={event => onCreate(event, activeDate)} aria-label="Create event"><Plus size={21}/> Add event</button></header>
      <div className="display-planner-toolbar"><div className="tablet-people" aria-label="Filter calendar by person"><button type="button" aria-pressed={!person} onClick={() => onPerson("")}>Everyone</button>{participants.some(p => p.active) && <select aria-label="Choose a person" value={person} onChange={event => onPerson(event.target.value)}><option value="">Choose a person</option>{participants.filter(p => p.active).map(p => <option key={p.id} value={p.id}>{p.displayName}</option>)}</select>}</div><div className="display-week-nav"><button onClick={() => onWeek(-1)} aria-label="Previous"><ArrowLeft size={20}/></button><button onClick={goToday}>Today</button><button onClick={() => onWeek(1)} aria-label="Next"><ArrowRight size={20}/></button></div></div>
      <nav className="display-week" aria-label="Choose a day">{days.map(day => { const date = screenDate(day), count = items.filter(item => item.date === date && (!person || item.participantIds.includes(person))).length; return <button key={date} onClick={() => setSelectedDay(date)} aria-pressed={date === activeDate} aria-label={day.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })} aria-current={date === today ? "date" : undefined}><span>{day.toLocaleDateString(undefined, { weekday: "short" })}</span><strong>{day.getDate()}</strong><i aria-hidden="true" className={count ? "has-items" : ""}/></button>; })}</nav>
      <div className="display-day-heading"><h3>{activeDate === today ? "Today, at a glance" : activeDay.toLocaleDateString(undefined, { weekday: "long" })}</h3><span>{dayItems.length} planned {dayItems.length === 1 ? "item" : "items"}</span></div>
      <div className="display-list-tabs" aria-label="Display list"><button aria-pressed={listView === "agenda"} onClick={() => setListView("agenda")}>Calendar · {appointments.length}</button><button aria-pressed={listView === "chores"} onClick={() => setListView("chores")}>Chores · {chores.length}</button></div>
      <div ref={dayLayout} className={`display-day-layout show-${listView}`}><section className="display-agenda" aria-label="Day schedule"><div className="display-section-title"><h4>On the calendar</h4><span>{appointments.length}</span></div>{appointments.length ? appointments.slice(currentEventPage * pageSize, (currentEventPage + 1) * pageSize).map(item => { const p = owner(item); return <button className="display-event" key={item.key} onClick={event => onOpen(item, event.currentTarget)} style={{ "--person-color": p?.color || "#b78253" } as CSSProperties}><time>{item.time || "All day"}</time><div><strong>{item.title}</strong><small>{[item.locationName, p?.displayName].filter(Boolean).join(" · ") || (item.kind === "info" ? "Homestead reminder" : "Together time")}</small></div><ArrowRight size={18} aria-hidden="true"/></button>; }) : <div className="display-open-day"><Sunset size={44} strokeWidth={1.2}/><h4>A little breathing room.</h4><p>No events scheduled for this day.</p><button onClick={event => onCreate(event, activeDate)}>Plan something together <Plus size={16}/></button></div>}{pager(currentEventPage, eventPages, setEventPage, "events")}</section>
      <section className="display-chores" aria-label="Day chores"><div className="display-section-title"><h4>Around the homestead</h4><Leaf size={19}/></div><p className="display-chore-summary">{chores.length ? `${complete} of ${chores.length} chores complete` : "The small things that keep home growing."}</p>{chores.length > 0 && <progress value={complete} max={chores.length} aria-label="Chores completed"/>}{chores.slice(currentChorePage * pageSize, (currentChorePage + 1) * pageSize).map(item => <button className={`display-chore ${item.done ? "is-done" : ""}`} key={item.key} onClick={event => onOpen(item, event.currentTarget)}><span className="display-check" aria-hidden="true">{item.done && <Check size={16}/>}</span><div><strong>{item.title}</strong><small>{owner(item)?.displayName || "Household"}{item.time ? ` · ${item.time}` : ""}</small></div><ArrowRight size={16} aria-hidden="true"/></button>)}{!chores.length && <div className="display-chore-empty"><Check size={26} strokeWidth={1.4}/><p>No chores scheduled.<br/>Enjoy the open space.</p></div>}{pager(currentChorePage, chorePages, setChorePage, "chores")}</section></div>
      <footer className="display-footer"><Leaf size={14}/><span>Rooted in home.</span><span>{activeDay.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}</span></footer>
    </section>
  </div>;
}
