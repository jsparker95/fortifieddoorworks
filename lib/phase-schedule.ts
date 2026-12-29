export const scheduledActivities = ["Production", "Delivery", "Installation", "Will Call", "Invoice Due", "Estimate Due"] as const;
export type ScheduledActivity = (typeof scheduledActivities)[number];
export type ScheduleEdge = "start" | "end";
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

// Treat the date and time as wall-clock values, independent of daylight saving.
const midnight = (day: string) => Date.parse(`${day}T00:00:00Z`);

export function shiftScheduleEvent<T extends PhaseScheduleEvent>(event: T, toDay: string): T {
  const offset = midnight(toDay) - midnight(event.date);
  const endDate = event.endDate ? new Date(midnight(event.endDate) + offset).toISOString().slice(0, 10) : undefined;
  return { ...event, date: toDay, endDate };
}

export function resizeScheduleEvent<T extends PhaseScheduleEvent>(event: T, edge: ScheduleEdge, day: string, position: number): T | null {
  const minutes = Math.round(Math.max(0, Math.min(1, position)) * 96) * 15;
  const [date, localTime] = new Date(midnight(day) + minutes * 60_000).toISOString().split("T");
  const time = localTime.slice(0, 5);
  const resized = edge === "start"
    ? { ...event, date, time, endDate: event.endDate ?? event.date }
    : { ...event, endDate: date, endTime: time };
  if (!validScheduleEvent(resized)) return null;
  if (resized.date === resized.endDate && resized.endTime && resized.endTime <= (resized.time || "00:00")) return null;
  return resized;
}

export function scheduleLastDay(event: PhaseScheduleEvent) {
  const endDate = event.endDate ?? event.date;
  return event.endTime === "00:00" && endDate > event.date
    ? new Date(midnight(endDate) - 1).toISOString().slice(0, 10)
    : endDate;
}

export function scheduleDayFraction(time: string) {
  const [hours, minutes] = time.split(":").map(Number);
  return (hours * 60 + minutes) / (24 * 60);
}

export function layoutScheduleWeek<T extends PhaseScheduleEvent>(
  events: readonly T[], days: readonly (string | null)[], { showTimeBounds = false } = {},
) {
  const firstColumn = days.findIndex((day) => day !== null);
  const lastColumn = days.findLastIndex((day) => day !== null);
  const firstDay = days[firstColumn];
  const lastDay = days[lastColumn];
  if (!firstDay || !lastDay) return { entries: [], laneCount: 0 };

  const segments = events.flatMap((event) => {
    const endDate = event.endDate ?? event.date;
    if (event.date > lastDay || endDate < firstDay) return [];

    const multiDay = endDate > event.date;
    const timeBounded = multiDay || (showTimeBounds && Boolean(event.time || event.endTime) &&
      (!event.endTime || event.endTime > (event.time || "00:00")));
    const continuesBefore = event.date < firstDay;
    const startColumn = continuesBefore ? firstColumn : days.indexOf(event.date);
    const endColumn = endDate > lastDay ? lastColumn : days.indexOf(endDate);
    if (startColumn < 0 || endColumn < 0) return [];
    const start = startColumn + (timeBounded && !continuesBefore && event.time ? scheduleDayFraction(event.time) : 0);
    const end = endColumn + (timeBounded && endDate <= lastDay && event.endTime ? scheduleDayFraction(event.endTime) : 1);
    // An event ending at midnight occupies no part of the next day.
    if (!(end > start)) return [];
    const continuesAfter = scheduleLastDay(event) > lastDay;
    return [{ event, start, end, multiDay, timeBounded, continuesBefore, continuesAfter }];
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

export function scheduleTimeForDate(event: PhaseScheduleEvent, date: string) {
  const start = date === event.date ? event.time : "";
  const end = date === (event.endDate ?? event.date) ? event.endTime : "";
  if (start && end) return `${start}–${end}`;
  if (end) return `until ${end}`;
  return start;
}
