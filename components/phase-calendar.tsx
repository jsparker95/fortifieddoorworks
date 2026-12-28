"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { scheduleCoversDate, scheduledActivities, scheduleTimeForDate, validScheduleEvent, type PhaseScheduleEvent, type ScheduledActivity } from "@/lib/phase-schedule";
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
        {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((label) => <strong className="calendar-weekday" key={label}>{label}</strong>)}
        {Array.from({ length: first.getDay() }, (_, i) => <div aria-hidden="true" key={`blank-${i}`} />)}
        {Array.from({ length: last.getDate() }, (_, i) => {
          const day = dateKey(new Date(month.getFullYear(), month.getMonth(), i + 1));
          const entries = monthEntries.filter((event) => scheduleCoversDate(event, day))
            .map((event) => ({ event, time: scheduleTimeForDate(event, day) }))
            .sort(({ event: a }, { event: b }) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));
          return <div className="calendar-day" key={day}>
            {editable && candidates.length ? <button type="button" className="icon-button" aria-label={`Schedule work on ${day}`} onClick={() => add(day)}>{i + 1}</button> : <span>{i + 1}</span>}
            {entries.map(({ event, time }) => (
              <button type="button" className="calendar-event" key={event.id} disabled={!editable} title={event.notes}
                onClick={() => { setSelection(event); setError(""); }}>
                <strong>{event.activity}{time ? ` · ${time}` : ""}</strong>
                {!phaseId && <span>{event.projectName} · {event.phaseName}</span>}
                {phaseId && event.notes && <span>{event.notes}</span>}
              </button>))}
          </div>;
        })}
      </div>
    </div>
  </section>;
}
