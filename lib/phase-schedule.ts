export const scheduledActivities = ["Production", "Delivery", "Installation", "Will Call"] as const;
export type ScheduledActivity = (typeof scheduledActivities)[number];
export type PhaseScheduleEvent = { id: string; activity: ScheduledActivity; date: string; time: string; notes: string };

export function validScheduleEvent(event: PhaseScheduleEvent) {
  const date = new Date(`${event.date}T00:00:00Z`);
  return scheduledActivities.includes(event.activity) && /^\d{4}-\d{2}-\d{2}$/.test(event.date) &&
    Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === event.date &&
    (!event.time || /^([01]\d|2[0-3]):[0-5]\d$/.test(event.time));
}
