export const scheduledActivities = ["Production", "Delivery", "Installation", "Will Call"] as const;
export type ScheduledActivity = (typeof scheduledActivities)[number];
export type PhaseScheduleEvent = {
  id: string;
  activity: ScheduledActivity;
  date: string;
  time: string;
  endDate?: string;
  endTime?: string;
  notes: string;
};

function validScheduleDate(value: string) {
  const date = new Date(`${value}T00:00:00Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function validScheduleTime(value: string) {
  return !value || /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

export function validScheduleEvent({ activity, date, time, endDate = date, endTime = "" }: PhaseScheduleEvent) {
  return scheduledActivities.includes(activity) && validScheduleDate(date) && validScheduleDate(endDate) &&
    validScheduleTime(time) && validScheduleTime(endTime) && endDate >= date &&
    (endDate > date || !time || !endTime || endTime >= time);
}

export function shiftScheduleEvent<T extends PhaseScheduleEvent>(event: T, fromDay: string, toDay: string): T {
  // Use calendar days so a daylight-saving transition does not change the local times.
  const midnight = (day: string) => Date.parse(`${day}T00:00:00Z`);
  const offset = midnight(toDay) - midnight(fromDay);
  const shift = (day: string) => new Date(midnight(day) + offset).toISOString().slice(0, 10);
  return { ...event, date: shift(event.date), endDate: event.endDate ? shift(event.endDate) : undefined };
}

function dayFraction(time: string) {
  const [hours, minutes] = time.split(":").map(Number);
  return (hours * 60 + minutes) / (24 * 60);
}

export function layoutScheduleWeek<T extends PhaseScheduleEvent>(events: readonly T[], days: readonly (string | null)[]) {
  const firstColumn = days.findIndex((day) => day !== null);
  const lastColumn = days.findLastIndex((day) => day !== null);
  const firstDay = days[firstColumn];
  const lastDay = days[lastColumn];
  if (!firstDay || !lastDay) return { entries: [], laneCount: 0 };

  const segments = events.flatMap((event) => {
    const endDate = event.endDate ?? event.date;
    if (event.date > lastDay || endDate < firstDay) return [];

    const multiDay = endDate > event.date;
    const continuesBefore = event.date < firstDay;
    const startColumn = continuesBefore ? firstColumn : days.indexOf(event.date);
    const endColumn = endDate > lastDay ? lastColumn : days.indexOf(endDate);
    if (startColumn < 0 || endColumn < 0) return [];
    const start = startColumn + (multiDay && !continuesBefore && event.time ? dayFraction(event.time) : 0);
    const end = endColumn + (multiDay && endDate <= lastDay && event.endTime ? dayFraction(event.endTime) : 1);
    // An event ending at midnight occupies no part of the next day.
    if (!(end > start)) return [];
    const continuesAfter = endDate > lastDay && !(event.endTime === "00:00" && endDate === dayAfter(lastDay));
    return [{ event, start, end, multiDay, continuesBefore, continuesAfter }];
  }).sort((a, b) => a.start - b.start || a.event.date.localeCompare(b.event.date) || a.event.time.localeCompare(b.event.time));

  const laneEnds: number[] = [];
  const entries = segments.map((segment) => {
    const available = laneEnds.findIndex((end) => end <= segment.start);
    const lane = available < 0 ? laneEnds.length : available;
    laneEnds[lane] = segment.end;
    return { ...segment, lane };
  });
  return { entries, laneCount: laneEnds.length };
}

function dayAfter(date: string) {
  const next = new Date(`${date}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return next.toISOString().slice(0, 10);
}

export function scheduleTimeForDate(event: PhaseScheduleEvent, date: string) {
  const start = date === event.date ? event.time : "";
  const end = date === (event.endDate ?? event.date) ? event.endTime : "";
  if (start && end) return `${start}–${end}`;
  if (end) return `until ${end}`;
  return start;
}
