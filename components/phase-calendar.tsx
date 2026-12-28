"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { layoutScheduleWeek, scheduledActivities, scheduleTimeForDate, validScheduleEvent, type PhaseScheduleEvent, type ScheduledActivity } from "@/lib/phase-schedule";
import type { Project } from "@/lib/types";

type CalendarEntry = PhaseScheduleEvent & { projectId: string; phaseId: string; projectName: string; phaseName: string };
const dateKey = (date: Date) => [date.getFullYear(), date.getMonth() + 1, date.getDate()]
  .map((part, index) => String(part).padStart(index === 0 ? 4 : 2, "0")).join("-");

export function PhaseCalendar({ projects, projectId, phaseId, editable, onChange }: {
  projects: Project[];
  projectId?: string;
  phaseId?: string;
  editable: boolean;
  onChange: (projectId: string, phaseId: string, event: PhaseScheduleEvent, remove?: boolean) => Promise<void>;
}) {
  const [month, setMonth] = useState(() => new Date());
  const [selection, setSelection] = useState<CalendarEntry | null>(null);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const dialogTitleId = useId();
  const editorOpen = selection !== null;
  useEffect(() => {
    const element = dialog.current;
    if (!editorOpen || !element) return;
    element.showModal();
    return () => element.close();
  }, [editorOpen]);

  const filteredProjects = projects.filter((project) => project.status !== "Archived" && (!projectId || project.id === projectId));
  const candidates = filteredProjects.flatMap((project) => (project.data.phases || [])
    .filter((phase) => !phaseId || phase.id === phaseId)
    .map((phase) => ({ projectId: project.id, projectName: project.name, phaseId: phase.id, phaseName: phase.name, events: phase.data.scheduledWork || [] })));
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const last = new Date(month.getFullYear(), month.getMonth() + 1, 0);
  const firstDay = dateKey(first);
  const lastDay = dateKey(last);
  const firstWeekOffset = first.getDay();
  const weekCount = Math.ceil((firstWeekOffset + last.getDate()) / 7);
  const monthEntries = candidates.flatMap(({ events, ...context }) => events
    .filter((event) => event.date <= lastDay && (event.endDate ?? event.date) >= firstDay)
    .map((event) => ({ ...event, ...context })));
  function move(delta: number) { setMonth(new Date(month.getFullYear(), month.getMonth() + delta, 1)); }
  function add(date = dateKey(new Date())) {
    const candidate = candidates[0];
    if (!editable || !candidate) return;
    const { events: _, ...context } = candidate;
    setSelection({ ...context, id: "", activity: "Production", date, time: "", notes: "" });
    setError("");
  }
  function closeEditor() {
    dialog.current?.close();
    setSelection(null);
  }
  async function save(event: FormEvent<HTMLFormElement>, remove = false) {
    event.preventDefault();
    if (!selection || !editable || working) return;
    if (!remove && !validScheduleEvent(selection)) {
      setError("Enter a valid date and time range. The end must be on or after the start.");
      return;
    }
    setWorking(true);
    setError("");
    const { id, activity, date, time, endDate = date, endTime = "", notes } = selection;
    try {
      await onChange(selection.projectId, selection.phaseId, { id: id || crypto.randomUUID(), activity, date, time, endDate, endTime, notes: notes.trim() }, remove);
      if (!remove && (date > lastDay || endDate < firstDay)) setMonth(new Date(`${date}T12:00:00`));
      closeEditor();
    } catch (failure) { setError((failure as { message?: string }).message || "Could not save this schedule change."); }
    finally { setWorking(false); }
  }
  return <section className="panel phase-calendar">
    <div className="panel-heading"><h2>{phaseId ? "Phase schedule" : "Calendar"}</h2>
      <div className="actions">
        <button type="button" className="icon-button" aria-label="Previous month" onClick={() => move(-1)}><ChevronLeft size={18} /></button>
        <strong>{month.toLocaleDateString("en-US", { month: "long", year: "numeric" })}</strong>
        <button type="button" className="icon-button" aria-label="Next month" onClick={() => move(1)}><ChevronRight size={18} /></button>
        {editable && <button type="button" className="button" disabled={!candidates.length} onClick={() => add(dateKey(month))}>Schedule work</button>}
      </div>
    </div>
    {selection && <dialog ref={dialog} className="editor" aria-labelledby={dialogTitleId}
      onCancel={(event) => {
        event.preventDefault();
        if (!working) closeEditor();
      }}>
      <form onSubmit={(event) => void save(event, (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "remove")}>
        <header><h2 id={dialogTitleId}>{selection.id ? "Edit scheduled work" : "Schedule work"}</h2></header>
        <div className="form-grid">
          <label className="wide">Project and phase<select required value={selection.phaseId} disabled={working || Boolean(selection.id)}
            onChange={(event) => {
              const candidate = candidates.find((item) => item.phaseId === event.target.value);
              if (!candidate) return;
              const { events: _, ...context } = candidate;
              setSelection({ ...selection, ...context });
            }}>
            {candidates.map((item) => <option key={item.phaseId} value={item.phaseId}>{item.projectName} · {item.phaseName}</option>)}
          </select></label>
          <label className="wide">Activity<select value={selection.activity} disabled={working} onChange={(event) => setSelection({ ...selection, activity: event.target.value as ScheduledActivity })}>
            {scheduledActivities.map((activity) => <option key={activity}>{activity}</option>)}
          </select></label>
          <label>Start date<input required type="date" value={selection.date} disabled={working} onChange={(event) => {
            const endDate = selection.endDate === selection.date ? undefined : selection.endDate;
            setSelection({ ...selection, date: event.target.value, endDate });
          }} /></label>
          <label>Start time<input type="time" value={selection.time} disabled={working} onChange={(event) => setSelection({ ...selection, time: event.target.value })} /></label>
          <label>End date<input required type="date" value={selection.endDate ?? selection.date} disabled={working} onChange={(event) => setSelection({ ...selection, endDate: event.target.value })} /></label>
          <label>End time<input type="time" value={selection.endTime ?? ""} disabled={working} onChange={(event) => setSelection({ ...selection, endTime: event.target.value })} /></label>
          <label className="wide"><span>Notes</span><textarea maxLength={500} rows={3} value={selection.notes} disabled={working} onChange={(event) => setSelection({ ...selection, notes: event.target.value })} /></label>
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        <footer>
          <button type="button" className="button secondary" disabled={working} onClick={closeEditor}>Cancel</button>
          <button type="submit" className="button" disabled={working}>Save</button>
          {selection.id && <button type="submit" value="remove" formNoValidate className="button secondary" disabled={working}>Remove event</button>}
        </footer>
      </form>
    </dialog>}
    <div className="table-scroll">
      <div className="phase-calendar-grid" aria-label="Calendar month">
        <div className="calendar-weekdays">
          {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((label) => <strong className="calendar-weekday" key={label}>{label}</strong>)}
        </div>
        {Array.from({ length: weekCount }, (_, week) => {
          const days = Array.from({ length: 7 }, (_, column) => {
            const number = week * 7 + column + 1 - firstWeekOffset;
            return number < 1 || number > last.getDate() ? null : dateKey(new Date(month.getFullYear(), month.getMonth(), number));
          });
          const { entries, laneCount } = layoutScheduleWeek(monthEntries, days);
          return <div className="calendar-week" key={week}
            style={{ gridTemplateRows: `42px ${laneCount ? `repeat(${laneCount}, max-content) ` : ""}minmax(4px, 1fr)` }}>
            {days.map((day, column) => <div className="calendar-day" key={column} aria-hidden={!day || undefined}
              style={{ gridColumn: column + 1 }}>
              {day && (editable && candidates.length
                ? <button type="button" className="icon-button" aria-label={`Schedule work on ${day}`} onClick={() => add(day)}>{Number(day.slice(-2))}</button>
                : <span>{Number(day.slice(-2))}</span>)}
            </div>)}
            {entries.map(({ event, start, end, lane, multiDay, continuesBefore, continuesAfter }) => {
              const firstColumn = Math.floor(start);
              const afterLastColumn = Math.ceil(end);
              const columns = afterLastColumn - firstColumn;
              const time = scheduleTimeForDate(event, days[firstColumn] ?? event.date);
              const activity = time ? `${event.activity} · ${time}` : event.activity;
              const context = !phaseId ? `${event.projectName} · ${event.phaseName}` : event.notes;
              const range = multiDay
                ? `${event.date} ${event.time}`.trim() + " to " + `${event.endDate} ${event.endTime || ""}`.trim()
                : "";
              const label = [multiDay ? event.activity : activity, context, range].filter(Boolean).join(" · ");
              return <button type="button" className={multiDay ? "calendar-event calendar-event-span" : "calendar-event"}
                key={`${event.projectId}/${event.phaseId}/${event.id}`} data-activity={event.activity} disabled={!editable} aria-label={label}
                title={[label, !phaseId ? event.notes : ""].filter(Boolean).join("\n")}
                style={{
                  gridColumn: `${firstColumn + 1} / ${afterLastColumn + 1}`,
                  gridRow: lane + 2,
                  ...(multiDay && {
                    marginInlineStart: `${(start - firstColumn) / columns * 100}%`,
                    marginInlineEnd: `${(afterLastColumn - end) / columns * 100}%`,
                    borderStartStartRadius: continuesBefore ? 0 : undefined,
                    borderEndStartRadius: continuesBefore ? 0 : undefined,
                    borderStartEndRadius: continuesAfter ? 0 : undefined,
                    borderEndEndRadius: continuesAfter ? 0 : undefined,
                  }),
                }}
                onClick={() => { setSelection(event); setError(""); }}>
                <strong>{activity}</strong>
                {context && <span>{context}</span>}
              </button>;
            })}
          </div>;
        })}
      </div>
    </div>
  </section>;
}
