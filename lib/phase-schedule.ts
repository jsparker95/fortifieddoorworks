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

export function scheduleCoversDate(event: PhaseScheduleEvent, date: string) {
  return event.date <= date && date <= (event.endDate ?? event.date);
}

export function scheduleTimeForDate(event: PhaseScheduleEvent, date: string) {
  const start = date === event.date ? event.time : "";
  const end = date === (event.endDate ?? event.date) ? event.endTime : "";
  if (start && end) return `${start}–${end}`;
  if (end) return `until ${end}`;
  return start;
}
