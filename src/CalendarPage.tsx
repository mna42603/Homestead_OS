import { productionDataPlatform } from "./dataPlatformRuntime";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Archive,
  CalendarDays,
  CirclePlus,
  Copy,
  Edit3,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react";
import { categories, category } from "./categories";
import {
  archiveEvent,
  createEvent,
  getEvent,
  listEvents,
  removeEvent,
  restoreEvent,
  updateEvent,
  type CalendarEvent,
} from "./eventRepository";
import { ParticipantSelector } from "./ParticipantSelector";
import { visibleParticipants, type Participant } from "./participants";
import { listTasks } from "./taskRepository";
import { canParticipantViewTask } from "./taskOperations";
import { sessionLocationViewer } from "./landModel";
import { openAsset } from "./assetStorage";
import { taskWorkLabel } from "./taskAssetLocation";
import type { TaskVisibility } from "./taskDomain";
import {
  activeSchedules,
  loadSchedule,
  moduleScheduleItems,
  type RecurrenceRule,
} from "./scheduling";
import { loadAnimalRecords } from "./livestockDomain";
import { controlClass } from "./controlSystem";
import { useModalSurface } from "./components/AccessibleDialog";
import { OperationalState } from "./OperationalState";
import { calendarWeekDays, configuredCalendarWeekStart, startOfCalendarWeek } from "./calendarWeek";
import { createEventPlan, createEventPlanTemplate, getEventPlanTemplate, getEventPlan, recordEventPlanReview, useEventPlanAgain, type EventPlanRecurrence } from "./eventPlans";
import { eventOccurrenceDates, occurrenceEndDate } from "./eventOccurrences";
import "./calendar.css";
import "./tabletCalendar.css";
import { SecondScreen } from "./SecondScreen";
import { dateOnlyFromLocalDate } from "./canonicalValues";
const iso = (d: Date) => dateOnlyFromLocalDate(d);

const blank = () => ({
  title: "",
  description: "",
  categoryId: "general",
  startDate: iso(new Date()),
  startTime: "",
  endDate: "",
  endTime: "",
  allDay: true,
  participantIds: [] as string[],
  visibility: "household" as TaskVisibility,
  recurrence: "none" as RecurrenceRule,
  recurrenceIntervalDays: "",
  reminderMinutes: "",
  location: "",
});
type Display = {
  key: string;
  kind: "task" | "event" | "info";
  id: string;
  title: string;
  date: string;
  time: string;
  categoryId: string;
  participantIds: string[];
  done?: boolean;
  generated: boolean;
  locationName?: string;
  maintenance: boolean;
};
export function CalendarPage() {
  const canManageEvents = !productionDataPlatform.isRestricted;
  const [tabletView, setTabletView] = useState(false);
  const [fullScreen, setFullScreen] = useState(false);
  useEffect(() => {
    const changed = () => setFullScreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", changed);
    return () => document.removeEventListener("fullscreenchange", changed);
  }, []);
  async function toggleFullScreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch { setError("Full screen is unavailable in this browser. Tablet view still works in this window."); }
  }
  const [weekStart, setWeekStart] = useState(() => configuredCalendarWeekStart()),
    [week, setWeek] = useState(() => startOfCalendarWeek(new Date(), configuredCalendarWeekStart())),
    [events, setEvents] = useState<CalendarEvent[]>([]),
    [participants, setParticipants] = useState<Participant[]>([]),
    [available, setAvailable] = useState(true),
    [mode, setMode] = useState<"create" | "edit" | null>(null),
    [selected, setSelected] = useState<Display | null>(null),
    [draft, setDraft] = useState(blank),
    [kindFilter, setKindFilter] = useState(""),
    [categoryFilter, setCategoryFilter] = useState(""),
    [participantFilter, setParticipantFilter] = useState(""),
    [showArchived, setShowArchived] = useState(false),
    [maintenanceOnly, setMaintenanceOnly] = useState(false),
    [error, setError] = useState(""),
    [planMode, setPlanMode] = useState(false),
    [planStageTitle, setPlanStageTitle] = useState(""),
    [planStageOffsetDays, setPlanStageOffsetDays] = useState("-7"),
    [planRecurrence, setPlanRecurrence] = useState<EventPlanRecurrence>("none"),
    [planIntervalMonths, setPlanIntervalMonths] = useState("1"),
    [reuseDate, setReuseDate] = useState(""),
    [planLesson, setPlanLesson] = useState("");
  const addEventTriggerRef = useRef<HTMLButtonElement>(null);
  const formTriggerRef = useRef<HTMLElement | null>(null);
  const detailTriggerRef = useRef<HTMLButtonElement | null>(null);
  const detailDialogRef = useRef<HTMLElement | null>(null);
  const eventFormRef = useRef<HTMLFormElement | null>(null);
  function refresh() {
    setEvents(listEvents(showArchived));
  }
  useEffect(refresh, [showArchived]);
  useEffect(() => {
    const refreshWeekStart = () => {
      const next = configuredCalendarWeekStart();
      setWeekStart(next);
      setWeek((current) => startOfCalendarWeek(current, next));
    };
    window.addEventListener("hearthland-settings-change", refreshWeekStart);
    window.addEventListener("hearthland-data-platform-ready", refreshWeekStart);
    refreshWeekStart();
    return () => { window.removeEventListener("hearthland-settings-change", refreshWeekStart); window.removeEventListener("hearthland-data-platform-ready", refreshWeekStart); };
  }, []);
  useEffect(() => {
    void visibleParticipants().then((r) => {
      setParticipants(r.members);
      setAvailable(r.available);
    });
    const changed = () => refresh();
    window.addEventListener("hearthland-calendar-change", changed);
    window.addEventListener("hearthland-task-change", changed);
    window.addEventListener("hearthland-assets-change", changed);
    window.addEventListener("hearthland-land-change", changed);
    return () => {
      window.removeEventListener("hearthland-calendar-change", changed);
      window.removeEventListener("hearthland-task-change", changed);
      window.removeEventListener("hearthland-assets-change", changed);
      window.removeEventListener("hearthland-land-change", changed);
    };
  }, [showArchived]);
  const viewer = sessionLocationViewer(),
    workforce = Boolean(
      viewer && ["dependent", "employee", "volunteer", "contractor"].includes(viewer.type),
    );
  const tasks = listTasks({ archived: showArchived }).filter(
    (t) => !workforce || !viewer || canParticipantViewTask(t, viewer),
  );
  const schedules = activeSchedules(loadSchedule());
  const animals = useMemo(loadAnimalRecords, []);
  const infos = moduleScheduleItems(animals).filter(
    (i) =>
      !schedules.some(
        (s) =>
          s.source === i.source &&
          s.sourceRecordId === i.sourceRecordId &&
          s.dueDate === i.dueDate,
      ),
  );
  const all: Display[] = [
    ...tasks
      .filter((t) => t.dueDate)
      .map((t) => ({
        key: `task:${t.id}`,
        kind: "task" as const,
        id: t.id,
        title: t.title,
        date: t.dueDate,
        time: t.dueTime,
        categoryId: t.categoryId,
        participantIds: t.assigneeIds,
        done: t.done,
        generated: t.generated,
        locationName: taskWorkLabel(t).locationName,
        maintenance:
          t.source === "property" &&
          Boolean(t.sourceRoutineId?.startsWith("maintenance-plan:")),
      })),
    ...events
      .filter(
        (e) => !workforce || !viewer || e.participantIds.includes(viewer.id) || (viewer.type === "dependent" && e.visibility === "household"),
      )
      .flatMap((e) => (e.generated ? [e.startDate] : eventOccurrenceDates(e, iso(week), iso(new Date(week.getFullYear(), week.getMonth(), week.getDate() + 6)))).map((date) => ({
        key: `event:${e.id}:${date}`,
        kind: "event" as const,
        id: e.id,
        title: e.title,
        date,
        time: e.allDay ? "" : e.startTime,
        categoryId: e.categoryId,
        participantIds: e.participantIds,
        generated: e.generated,
        maintenance:
          e.source === "property" &&
          Boolean(e.sourceRoutineId?.startsWith("maintenance-plan:")),
      }))),
    ...infos
      .filter((i) => !workforce || !viewer || i.assigneeIds.includes(viewer.id) || (viewer.type === "dependent" && i.householdVisible))
      .map((i) => ({
        key: `info:${i.id}`,
        kind: "info" as const,
        id: i.id,
        title: i.title,
        date: i.dueDate,
        time: i.time,
        categoryId: i.category,
        participantIds: i.assigneeIds,
        generated: true,
        maintenance:
          i.source === "property" &&
          Boolean(i.sourceRoutineId?.startsWith("maintenance-plan:")),
      })),
  ];
  const shown = all.filter(
    (x) =>
      (!kindFilter || x.kind === kindFilter) &&
      (!categoryFilter || x.categoryId === categoryFilter) &&
      (!participantFilter || x.participantIds.includes(participantFilter)) &&
      (!maintenanceOnly || x.maintenance),
  );
  const hasCalendarFilters = Boolean(kindFilter || categoryFilter || participantFilter || maintenanceOnly || showArchived);
  const clearCalendarFilters = () => { setKindFilter(""); setCategoryFilter(""); setParticipantFilter(""); setMaintenanceOnly(false); setShowArchived(false); };
  const days = useMemo(
    () =>
      Array.from({ length: 7 }, (_, i) => {
        const d = new Date(week);
        d.setDate(d.getDate() + i);
        return d;
      }),
    [week],
  );
  function openCreate(event: React.MouseEvent<HTMLButtonElement>) {
    formTriggerRef.current = event.currentTarget; setDraft(blank()); setPlanMode(false); setPlanStageTitle(""); setPlanStageOffsetDays("-7"); setPlanRecurrence("none"); setPlanIntervalMonths("1"); setMode("create"); setSelected(null); setError("");
  }
  function openCreatePlan(event: React.MouseEvent<HTMLButtonElement>) {
    formTriggerRef.current = event.currentTarget; setDraft(blank()); setPlanMode(true); setPlanStageTitle(""); setPlanStageOffsetDays("-7"); setPlanRecurrence("none"); setPlanIntervalMonths("1"); setMode("create"); setSelected(null); setError("");
  }
  function closeForm() {
    setMode(null); setPlanMode(false);
  }
  function openDisplay(item: Display, trigger: HTMLButtonElement) {
    if (item.kind === "task") {
      sessionStorage.setItem("hearthland.open-task", item.id);
      sessionStorage.setItem("hearthland.operation-surface", "calendar");
      window.location.hash = "tasks";
      return;
    }
    detailTriggerRef.current = trigger;
    setReuseDate(item.date); setPlanLesson("");
    setSelected(item);
  }
  function closeDetails() {
    setSelected(null);
  }
  function openEdit(event: CalendarEvent) {
    setDraft({
      title: event.title,
      description: event.description,
      categoryId: event.categoryId,
      startDate: event.startDate,
      startTime: event.startTime,
      endDate: event.endDate,
      endTime: event.endTime,
      allDay: event.allDay,
      participantIds: event.participantIds,
      visibility: event.visibility,
      recurrence: event.recurrence,
      recurrenceIntervalDays: String(event.recurrenceIntervalDays ?? ""),
      reminderMinutes:
        event.reminderMinutes === null ? "" : String(event.reminderMinutes),
      location: event.location,
    });
    formTriggerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : addEventTriggerRef.current;
    setMode("edit");
    setSelected({
      key: `event:${event.id}`,
      kind: "event",
      id: event.id,
      title: event.title,
      date: event.startDate,
      time: event.startTime,
      categoryId: event.categoryId,
      participantIds: event.participantIds,
      generated: event.generated,
      maintenance:
        event.source === "property" &&
        Boolean(event.sourceRoutineId?.startsWith("maintenance-plan:")),
    });
    setError("");
  }
  function save(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!draft.title.trim()) {
      setError("Event title is required.");
      return;
    }
    if (draft.recurrence === "interval" && (!Number.isInteger(Number(draft.recurrenceIntervalDays)) || Number(draft.recurrenceIntervalDays) < 1)) {
      setError("Choose a custom interval in whole days greater than zero.");
      return;
    }
    const start = `${draft.startDate}T${draft.allDay ? "00:00" : draft.startTime || "00:00"}`,
      end = `${draft.endDate || draft.startDate}T${draft.allDay ? "23:59" : draft.endTime || draft.startTime || "23:59"}`;
    if (end < start) {
      setError("Event end must be after its start.");
      return;
    }
    const input = {
      title: draft.title.trim(),
      description: draft.description,
      categoryId: draft.categoryId,
      startDate: draft.startDate,
      startTime: draft.allDay ? "" : draft.startTime,
      endDate: draft.endDate,
      endTime: draft.allDay ? "" : draft.endTime,
      allDay: draft.allDay,
      participantIds: draft.participantIds,
      visibility: draft.visibility,
      recurrence: draft.recurrence,
      recurrenceIntervalDays: draft.recurrence === "interval" ? Number(draft.recurrenceIntervalDays) : null,
      reminderMinutes:
        draft.reminderMinutes === "" ? null : Number(draft.reminderMinutes),
      source: "manual" as const,
      sourceRecordId: null,
      sourceRoutineId: null,
      generated: false,
      linkedTaskIds: [],
      location: draft.location,
    };
    if (planMode && mode === "create") {
      try {
        const offsetDays = Number(planStageOffsetDays), intervalMonths = Number(planIntervalMonths);
        if (!Number.isInteger(offsetDays)) throw new Error("Preparation timing must be whole days.");
        if (planRecurrence === "custom" && (!Number.isInteger(intervalMonths) || intervalMonths < 1)) throw new Error("Choose a custom recurrence in whole months.");
        const plan = createEventPlan({ title: input.title, attendeeSummary: input.description, internalNotes: "", startDate: input.startDate, startTime: input.startTime, allDay: input.allDay, location: input.location, visibility: input.visibility, participantIds: input.participantIds, stages: planStageTitle.trim() ? [{ id: crypto.randomUUID(), title: planStageTitle.trim(), instructions: "", kind: offsetDays < 0 ? "before" : offsetDays > 0 ? "after" : "day-of", offsetMinutes: offsetDays * 1440, time: "", assigneeIds: [], categoryId: input.categoryId, priority: "normal", visibility: input.visibility, estimatedMinutes: null, checklist: [], enabled: true }] : [] });
        if (planRecurrence !== "none") createEventPlanTemplate(plan.id, { recurrence: planRecurrence, intervalMonths });
      } catch (reason) { setError(reason instanceof Error ? reason.message : "Event Plan could not be saved."); return; }
    } else if (mode === "edit" && selected) updateEvent(selected.id, input);
    else createEvent(input);
    closeForm();
    setSelected(null);
    refresh();
  }
  function destroy(event: CalendarEvent) {
    if (!confirm(`Permanently delete ${event.title}?`)) return;
    const result = removeEvent(event.id);
    if (!result.ok) {
      setError("Generated events and events linked to tasks must be archived.");
      return;
    }
    setSelected(null);
    refresh();
  }
  const detail = selected?.kind === "event" ? getEvent(selected.id) : null;
  const linkedPlan = detail?.source === "events" && detail.sourceRecordId ? getEventPlan(detail.sourceRecordId) : null;
  function reuseLinkedPlan() {
    if (!linkedPlan) return;
    try { useEventPlanAgain(linkedPlan.id, reuseDate); setSelected(null); refresh(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "The Event Plan could not be reused."); }
  }
  function savePlanLesson() {
    if (!linkedPlan) return;
    try { recordEventPlanReview(linkedPlan.id, planLesson); setPlanLesson(""); refresh(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "The Event Plan lesson could not be saved."); }
  }
  useModalSurface(Boolean(detail && !mode), closeDetails, detailDialogRef, detailTriggerRef);
  useModalSurface(Boolean(mode), closeForm, eventFormRef, formTriggerRef);
  return (
    <section className={tabletView ? "calendar-page calendar-tablet" : "calendar-page"}>
      {tabletView ? <SecondScreen days={days} items={all} participants={participants} person={participantFilter} onPerson={setParticipantFilter} onWeek={offset => setWeek(current => { const next = new Date(current); next.setDate(next.getDate() + offset * 7); return next; })} onToday={() => setWeek(startOfCalendarWeek(new Date(), weekStart))} onOpen={openDisplay} onCreate={(event, date) => { openCreate(event); setDraft(current => ({ ...current, startDate: date })); }} onExit={() => setTabletView(false)} onFullScreen={toggleFullScreen} fullScreen={fullScreen}/> : <>
      <section className="page-title">
        <div>
          <span className="eyebrow">Shared coordination</span>
          <h1>Calendar</h1>
          <p>
            Scheduled tasks, standalone events, and module information in one
            view.
          </p>
        </div>
        <div className="calendar-page-actions">
        <button className={controlClass("secondary")} type="button" aria-pressed={tabletView} onClick={() => { setShowArchived(false); setTabletView(true); }}>Tablet view</button>
        <button
          ref={addEventTriggerRef}
          className={controlClass("primary")}
          aria-label="Create event" data-walkthrough-anchor="create-event"
          onClick={openCreate} disabled={!canManageEvents} title={!canManageEvents ? "Ask a manager to create or change events." : undefined}
        >
          <CirclePlus />
          Create event
        </button>
        <button className={controlClass("secondary")} type="button" disabled={!canManageEvents} onClick={openCreatePlan}>Plan event work</button>
        </div>
      </section>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="calendar-filters">
        <select
          value={kindFilter}
          onChange={(e) => setKindFilter(e.target.value)}
        >
          <option value="">Tasks and events</option>
          <option value="task">Tasks</option>
          <option value="event">Events</option>
          <option value="info">Information</option>
        </select>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
        >
          <option value="">All categories</option>
          {categories.map((c) => (
            <option value={c.id} key={c.id}>
              {c.label}
            </option>
          ))}
        </select>
        <select
          value={participantFilter}
          onChange={(e) => setParticipantFilter(e.target.value)}
        >
          <option value="">All participants</option>
          {participants
            .filter((p) => p.active)
            .map((p) => (
              <option value={p.id} key={p.id}>
                {p.displayName}
              </option>
            ))}
        </select>
        <label>
          <input
            type="checkbox"
            checked={maintenanceOnly}
            onChange={(e) => setMaintenanceOnly(e.target.checked)}
          />{" "}
          Maintenance
        </label>
        <label>
          <input
            type="checkbox"
            checked={showArchived}
            onChange={(e) => setShowArchived(e.target.checked)}
          />{" "}
          Archived
        </label>
        <button
          className={controlClass("secondary", "compact")}
          onClick={clearCalendarFilters}
        >
          Clear
        </button>
      </div>
      {shown.length === 0 && <OperationalState kind={hasCalendarFilters ? "filtered" : "empty"} title={hasCalendarFilters ? "No scheduled items match these filters" : "Nothing is scheduled for this view"} detail={hasCalendarFilters ? "Your scheduled work and events are retained. Clear filters to review them." : "Use the Create event action above when something needs a time; tasks with due dates appear here automatically."} action={hasCalendarFilters ? { label: "Clear filters", onClick: clearCalendarFilters } : undefined} />}
      <section className="week-panel">
        <div className="calendar-toolbar">
          <button
            className={controlClass("secondary", "compact")}
          onClick={() =>
              setWeek((d) => {
                const n = new Date(d);
                n.setDate(n.getDate() - 7);
                return n;
              })
            }
          >
            Previous
          </button>
          <h2>
            {week.toLocaleDateString("en-US", {
              month: "long",
              day: "numeric",
            })}{" "}
            -{" "}
            {days[6].toLocaleDateString("en-US", {
              month: "long",
              day: "numeric",
            })}
          </h2>
          <button
            className={controlClass("secondary", "compact")}
            onClick={() => setWeek(startOfCalendarWeek(new Date(), weekStart))}
          >
            Today
          </button>
          <button
            className={controlClass("secondary", "compact")}
          onClick={() =>
              setWeek((d) => {
                const n = new Date(d);
                n.setDate(n.getDate() + 7);
                return n;
              })
            }
          >
            Next
          </button>
        </div>
        <div className="week-board">
          {days.map((day) => (
            <article
              className={
                iso(day) === iso(new Date())
                  ? "calendar-day today"
                  : "calendar-day"
              }
              key={iso(day)}
            >
              <header>
                <small>
                  {day.toLocaleDateString("en-US", { weekday: "short" })}
                </small>
                <b>{day.getDate()}</b>
              </header>
              <div>
                {shown
                  .filter((x) => x.date === iso(day))
                  .map((item) => (
                    <button
                      className={`calendar-item ${item.kind} ${item.done ? "done" : ""}`}
                      key={item.key}
                      onClick={(event) => openDisplay(item, event.currentTarget)}
                    >
                      <span />
                      <div>
                        <b>{item.title}</b>
                        <small>
                          {item.time || "All day"} / {item.kind}
                          {item.generated ? " / generated" : ""}
                          {item.maintenance ? " / maintenance" : ""}
                          {item.locationName ? ` / ${item.locationName}` : ""}
                        </small>
                      </div>
                    </button>
                  ))}
              </div>
            </article>
          ))}
        </div>
      </section>
      </>}
      {tabletView && error && <p className="form-error" role="alert">{error}</p>}
      {detail && !mode && createPortal(
        <div className="modal-backdrop" onMouseDown={closeDetails}>
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="calendar-event-detail-title"
            className="modal record-detail"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <button
              className={controlClass("icon")}
              autoFocus
              aria-label="Close event details"
              onClick={closeDetails}
            >
              <X />
            </button>
            <span className="eyebrow">
              {detail.generated ? "Generated event" : "Calendar event"}
            </span>
            <h2 id="calendar-event-detail-title">{detail.title}</h2>
            <p>{detail.description || "No description."}</p>
            {detail.recurrence !== "none" && <p>Editing, archiving, or deleting this event applies to the entire repeating series.</p>}
            <dl>
              <dt>When</dt>
              <dd>
                {selected?.date ?? detail.startDate}{" "}
                {detail.allDay ? "All day" : detail.startTime}
                {detail.endDate
                  ? ` through ${occurrenceEndDate(detail, selected?.date ?? detail.startDate)} ${detail.endTime}`
                  : ""}
              </dd>
              <dt>Category</dt>
              <dd>{category(detail.categoryId).label}</dd>
              <dt>Participants</dt>
              <dd>
                {detail.participantIds
                  .map(
                    (id) =>
                      participants.find((p) => p.id === id)?.displayName ??
                      "Unavailable participant",
                  )
                  .join(", ") || "None"}
              </dd>
              <dt>Visibility</dt>
              <dd>{detail.visibility}</dd>
              <dt>Reminder</dt>
              <dd>
                {detail.reminderMinutes === null
                  ? "None"
                  : `${detail.reminderMinutes} minutes before`}
              </dd>
              <dt>Repeats</dt>
              <dd>{detail.recurrence}{detail.recurrence === "interval" ? ` (${detail.recurrenceIntervalDays ?? 1} days)` : ""}</dd>
              <dt>Location</dt>
              <dd>{detail.location || "Not set"}</dd>
              <dt>Source</dt>
              <dd>
                {detail.source === "property" && detail.sourceRecordId
                  ? "Linked property asset"
                  : detail.source}
              </dd>
            </dl>
            {linkedPlan && canManageEvents && <section className="event-plan-stage">
              <h3>Reusable Event Plan</h3>
              <p>{linkedPlan.templateId ? `This occurrence uses template version ${linkedPlan.templateVersion ?? 1}.` : "Use this completed plan again when the same kind of event comes around."} Completed preparation Tasks stay in their historical occurrence.</p>
              <label>Use this plan again on
                <input aria-label="Use this Event Plan again on" type="date" value={reuseDate} onChange={(event) => setReuseDate(event.target.value)} />
              </label>
              <button type="button" onClick={reuseLinkedPlan}>Use this plan again</button>
              <label>What should change next time? <span className="task-field-optional">Optional</span>
                <textarea aria-label="Event Plan lesson" value={planLesson} onChange={(event) => setPlanLesson(event.target.value)} placeholder="Record a lesson before proposing a template update." />
              </label>
              <button type="button" disabled={!planLesson.trim()} onClick={savePlanLesson}>Save plan lesson</button>
              <h4>Lessons for next time</h4>
              {(linkedPlan.templateId ? getEventPlanTemplate(linkedPlan.templateId)?.history.filter(entry => entry.action === "reviewed") ?? [] : []).map(entry => <article key={entry.id}><time>{new Date(entry.at).toLocaleDateString()}</time><p>{entry.detail}</p></article>)}
            </section>}
            {canManageEvents && <div className="modal-actions">
              {detail.source === "property" && detail.sourceRecordId && (
                <button onClick={() => openAsset(detail.sourceRecordId!)}>
                  Open asset
                </button>
              )}
              <button onClick={() => openEdit(detail)}>
                <Edit3 />
                Edit
              </button>
              {detail.archived ? (
                <button
                  onClick={() => {
                    restoreEvent(detail.id);
                    setSelected(null);
                    refresh();
                  }}
                >
                  <RotateCcw />
                  Restore
                </button>
              ) : (
                <button
                  onClick={() => {
                    archiveEvent(detail.id);
                    setSelected(null);
                    refresh();
                  }}
                >
                  <Archive />
                  Archive
                </button>
              )}
              <button
                onClick={() => {
                  const { id, archived, createdAt, updatedAt, ...copy } =
                    detail;
                  createEvent({
                    ...copy,
                    title: `${copy.title} (copy)`,
                    generated: false,
                    source: "manual",
                    sourceRecordId: null,
                    sourceRoutineId: null,
                  });
                  setSelected(null);
                  refresh();
                }}
              >
                <Copy />
                Duplicate
              </button>
              <button
                className={controlClass("destructive")}
                onClick={() => destroy(detail)}
              >
                <Trash2 />
                Delete
              </button>
            </div>}
          </section>
        </div>, document.body)}
      {mode && createPortal(
        <div className="modal-backdrop" onMouseDown={closeForm}>
          <form
            role="dialog"
            aria-modal="true"
            aria-labelledby="calendar-event-form-title"
            className="modal event-form"
            onSubmit={save}
            onMouseDown={(e) => e.stopPropagation()}
          >
            <button
              className={controlClass("icon")}
              type="button"
              aria-label="Close event form"
              onClick={closeForm}
            >
              <X />
            </button>
            <span className="eyebrow">
              {mode === "edit" ? "Edit event" : planMode ? "New Event Plan" : "New event"}
            </span>
            <h2 id="calendar-event-form-title">
              {mode === "edit" ? "Update event" : planMode ? "Plan an event and its work" : "Add to calendar"}
            </h2>
            <div className="form-grid">
              <p className="task-form-intro wide">
                Add the event, where it happens, and when it starts. Sharing,
                reminders, and recurrence are optional.
              </p>
              <label className="wide task-field-title">
                Title <span className="task-field-required">Required</span>
                <input
                  required
                  autoFocus
                  value={draft.title}
                  onChange={(e) =>
                    setDraft({ ...draft, title: e.target.value })
                  }
                  aria-describedby="event-title-guidance"
                />
                <small id="event-title-guidance">
                  Use a clear name people will recognize in the shared calendar.
                </small>
              </label>
              {planMode && <section className="wide event-plan-stage">
  <h3>Preparation work <span className="task-field-optional">Optional</span></h3>
  <p>Start with the event. Add one preparation Task now or leave it blank and add work later.</p>
  <label>First preparation Task<input value={planStageTitle} onChange={(e) => setPlanStageTitle(e.target.value)} placeholder="Mow arrival path" /></label>
  <label>Days before / after event<input type="number" value={planStageOffsetDays} onChange={(e) => setPlanStageOffsetDays(e.target.value)} /><small>Use a negative value before, 0 for day-of, or a positive value after. This Task stays no more visible than the event.</small></label>
  <label>Repeat this plan <span className="task-field-optional">Optional</span>
    <select aria-label="Repeat this Event Plan" value={planRecurrence} onChange={(e) => setPlanRecurrence(e.target.value as EventPlanRecurrence)}>
      <option value="none">Do not repeat</option><option value="monthly">Monthly</option><option value="quarterly">Quarterly</option><option value="semiannual">Every six months</option><option value="annual">Yearly</option><option value="custom">Custom months</option>
    </select>
    <small>Repeat settings create a reusable template. Future occurrences keep a visible template version.</small>
  </label>
  {planRecurrence === "custom" && <label>Repeat every number of months<input aria-label="Custom Event Plan recurrence months" type="number" min="1" value={planIntervalMonths} onChange={(e) => setPlanIntervalMonths(e.target.value)} /></label>}
</section>}
              <label className="wide">
                Description{" "}
                <span className="task-field-optional">Optional</span>
                <textarea
                  value={draft.description}
                  onChange={(e) =>
                    setDraft({ ...draft, description: e.target.value })
                  }
                />
                <small>
                  Add only the context attendees need before the event.
                </small>
              </label>
              <label>
                Category
                <select
                  value={draft.categoryId}
                  onChange={(e) =>
                    setDraft({ ...draft, categoryId: e.target.value })
                  }
                >
                  {categories
                    .filter((c) => c.event)
                    .map((c) => (
                      <option value={c.id} key={c.id}>
                        {c.label}
                      </option>
                    ))}
                </select>
              </label>
              <label>
                Location
                <input
                  value={draft.location}
                  onChange={(e) =>
                    setDraft({ ...draft, location: e.target.value })
                  }
                />
              </label>
              <label>
                Start date
                <input
                  required
                  type="date"
                  value={draft.startDate}
                  onChange={(e) =>
                    setDraft({ ...draft, startDate: e.target.value })
                  }
                />
              </label>
              <label>
                Start time
                <input
                  type="time"
                  disabled={draft.allDay}
                  value={draft.startTime}
                  onChange={(e) =>
                    setDraft({ ...draft, startTime: e.target.value })
                  }
                />
              </label>
              <label>
                End date
                <input
                  type="date"
                  value={draft.endDate}
                  onChange={(e) =>
                    setDraft({ ...draft, endDate: e.target.value })
                  }
                />
              </label>
              <label>
                End time
                <input
                  type="time"
                  disabled={draft.allDay}
                  value={draft.endTime}
                  onChange={(e) =>
                    setDraft({ ...draft, endTime: e.target.value })
                  }
                />
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={draft.allDay}
                  onChange={(e) =>
                    setDraft({ ...draft, allDay: e.target.checked })
                  }
                />{" "}
                All day
              </label>
            </div>
            <details className="event-form-advanced">
              <summary>More planning options</summary>
              <p>
                Optional sharing, reminders, and recurrence can be added without
                slowing down a simple calendar entry.
              </p>
              <div className="form-grid">
                <label>
                  Visibility
                  <select
                    value={draft.visibility}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        visibility: e.target.value as TaskVisibility,
                      })
                    }
                  >
                    <option value="household">Household</option>
                    <option value="assigned">Assigned people</option>
                    <option value="private">Private</option>
                    <option value="workforce">Workforce</option>
                  </select>
                </label>
                <label>
                  Reminder
                  <select
                    value={draft.reminderMinutes}
                    onChange={(e) =>
                      setDraft({ ...draft, reminderMinutes: e.target.value })
                    }
                  >
                    <option value="">None</option>
                    <option value="0">At start</option>
                    <option value="15">15 minutes before</option>
                    <option value="60">1 hour before</option>
                    <option value="1440">1 day before</option>
                  </select>
                </label>
                <label>
                  Repeats
                  <select
                    value={draft.recurrence}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        recurrence: e.target.value as RecurrenceRule,
                      })
                    }
                  >
                    <option value="none">Does not repeat</option>
                    <option value="daily">Daily</option>
                    <option value="weekly">Weekly</option>
                    <option value="monthly">Monthly</option>
                    <option value="interval">Custom interval</option>
                  </select>
                </label>
                {draft.recurrence === "interval" && <label>Repeat every number of days<input type="number" min="1" step="1" value={draft.recurrenceIntervalDays} onChange={e => setDraft({ ...draft, recurrenceIntervalDays: e.target.value })} required /></label>}
              </div>
            </details>
            <ParticipantSelector
              participants={participants}
              available={available}
              value={draft.participantIds}
              onChange={(ids) => setDraft({ ...draft, participantIds: ids })}
            />
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <div className="modal-actions">
              <button type="button" onClick={closeForm}>
                Cancel
              </button>
              <button className={controlClass("primary")}>Save event</button>
            </div>
          </form>
        </div>, document.body)}
    </section>
  );
}
