import assert from "node:assert/strict";
import test from "node:test";
import { layoutScheduleWeek, resizeScheduleEvent, scheduleLastDay, scheduleTimeForDate, shiftScheduleEvent, validScheduleEvent, type PhaseScheduleEvent } from "../lib/phase-schedule";

const existing: PhaseScheduleEvent = {
  id: "delivery",
  activity: "Delivery",
  date: "2027-01-31",
  time: "16:00",
  notes: "",
};

test("invoice and estimate deadlines are valid scheduled activities", () => {
  assert.equal(validScheduleEvent({ ...existing, activity: "Invoice Due", time: "" }), true);
  assert.equal(validScheduleEvent({ ...existing, activity: "Estimate Due", time: "" }), true);
});

test("moving a legacy card keeps its time, notes, and ID", () => {
  const entry = { ...existing, notes: "Confirm the site contact" };
  assert.deepEqual(shiftScheduleEvent(entry, "2027-02-02"), {
    ...entry,
    date: "2027-02-02",
    endDate: undefined,
  });
});

test("a moved bar starts on the target day and keeps its duration and times", () => {
  const entry = { ...existing, date: "2027-03-10", endDate: "2027-03-12", endTime: "09:30" };
  assert.deepEqual(shiftScheduleEvent(entry, "2027-03-15"), {
    ...entry,
    date: "2027-03-15",
    endDate: "2027-03-17",
  });
  assert.deepEqual(shiftScheduleEvent(entry, "2027-02-28"), {
    ...entry,
    date: "2027-02-28",
    endDate: "2027-03-02",
  });
});

test("resizing either edge changes only that edge and snaps to a quarter hour", () => {
  const entry = { ...existing, endDate: "2027-02-03", endTime: "09:30" };
  assert.deepEqual(resizeScheduleEvent(entry, "start", "2027-02-01", 0.512), {
    ...entry, date: "2027-02-01", time: "12:15",
  });
  assert.deepEqual(resizeScheduleEvent(entry, "end", "2027-02-02", 0.75), {
    ...entry, endDate: "2027-02-02", endTime: "18:00",
  });
  assert.equal(resizeScheduleEvent(entry, "start", "2027-02-03", 0.5), null);
  assert.equal(resizeScheduleEvent(entry, "end", "2027-01-31", 16 / 24), null);
});

test("midnight ends on the edge of the last occupied day", () => {
  const entry = resizeScheduleEvent(existing, "end", "2027-02-01", 1);
  assert.equal(entry?.endDate, "2027-02-02");
  assert.equal(entry?.endTime, "00:00");
  assert.ok(entry);
  assert.equal(scheduleLastDay(entry), "2027-02-01");
  assert.equal(scheduleLastDay(shiftScheduleEvent(entry, "2027-03-01")), "2027-03-02");
});

test("moving a legacy card's start earlier leaves its original end day intact", () => {
  assert.deepEqual(resizeScheduleEvent(existing, "start", "2027-01-30", 0.25), {
    ...existing, date: "2027-01-30", time: "06:00", endDate: "2027-01-31",
  });
});

test("existing date-only and timed entries stay valid and occupy a single day", () => {
  assert.equal(validScheduleEvent(existing), true);
  assert.equal(validScheduleEvent({ ...existing, time: "" }), true);
  const { entries } = layoutScheduleWeek([existing], ["2027-01-31", "2027-02-01"]);
  assert.deepEqual(entries.map(({ start, end }) => [start, end]), [[0, 1]]);
  assert.equal(scheduleTimeForDate(existing, "2027-01-31"), "16:00");
});

test("a work range covers both endpoints and intervening dates across months", () => {
  const range = { ...existing, endDate: "2027-02-02", endTime: "08:00" };
  assert.equal(validScheduleEvent(range), true);
  assert.equal(validScheduleEvent({ ...range, time: "", endTime: "" }), true);
  const january = layoutScheduleWeek([range], ["2027-01-31", null, null]).entries[0];
  const february = layoutScheduleWeek([range], [null, "2027-02-01", "2027-02-02", "2027-02-03"]).entries[0];
  assert.deepEqual([january.start, january.end, january.continuesAfter], [16 / 24, 1, true]);
  assert.deepEqual([february.start, february.end, february.continuesBefore], [1, 2 + 8 / 24, true]);
  assert.equal(scheduleTimeForDate(range, "2027-01-31"), "16:00");
  assert.equal(scheduleTimeForDate(range, "2027-02-01"), "");
  assert.equal(scheduleTimeForDate(range, "2027-02-02"), "until 08:00");
});

test("noon-to-noon bars begin and end halfway across their days", () => {
  const range = { ...existing, time: "12:00", endDate: "2027-02-01", endTime: "12:00" };
  const days = ["2027-01-31", "2027-02-01", "2027-02-02"];
  const { entries } = layoutScheduleWeek([range], days);
  assert.deepEqual(entries.map(({ start, end, lane }) => [start, end, lane]), [[0.5, 1.5, 0]]);
  const untimed = layoutScheduleWeek([{ ...range, time: "", endTime: "" }], days);
  assert.deepEqual(untimed.entries.map(({ start, end }) => [start, end]), [[0, 2]]);
});

test("a same-day resize preview uses the exact hours while the event card occupies the day", () => {
  const days = [null, "2027-01-31", "2027-02-01"];
  const event = { ...existing, time: "06:00", endDate: existing.date, endTime: "18:00" };
  const [card] = layoutScheduleWeek([event], days).entries;
  const [preview] = layoutScheduleWeek([event], days, { showTimeBounds: true }).entries;
  assert.deepEqual([card.start, card.end], [1, 2]);
  assert.deepEqual([preview.start, preview.end], [1.25, 1.75]);
});

test("week breaks clip the bar and an event ending at midnight does not enter the new day", () => {
  const range = { ...existing, date: "2027-01-30", time: "12:00", endDate: "2027-01-31", endTime: "12:00" };
  const saturday = [null, null, null, null, null, null, "2027-01-30"];
  const sunday = ["2027-01-31", "2027-02-01"];
  const before = layoutScheduleWeek([range], saturday).entries[0];
  const after = layoutScheduleWeek([range], sunday).entries[0];
  assert.deepEqual([before.start, before.end, before.continuesAfter], [6.5, 7, true]);
  assert.deepEqual([after.start, after.end, after.continuesBefore], [0, 0.5, true]);
  const midnight = { ...range, endTime: "00:00" };
  assert.equal(layoutScheduleWeek([midnight], saturday).entries[0].continuesAfter, false);
  assert.deepEqual(layoutScheduleWeek([midnight], sunday).entries, []);
});

test("overlapping bars stack while adjacent ranges can share a row", () => {
  const first = { ...existing, time: "12:00", endDate: "2027-02-01", endTime: "12:00" };
  const overlap = { ...first, id: "overlap", time: "18:00" };
  const adjacent = { ...first, id: "adjacent", date: "2027-02-01", endDate: "2027-02-02" };
  const days = ["2027-01-31", "2027-02-01", "2027-02-02"];
  const { entries, laneCount } = layoutScheduleWeek([adjacent, overlap, first], days);
  assert.equal(laneCount, 2);
  assert.deepEqual(entries.map(({ event, lane }) => [event.id, lane]), [["delivery", 0], ["overlap", 1], ["adjacent", 0]]);
});

test("same-day ranges show both times and reject an end time before the start", () => {
  const range = { ...existing, endDate: existing.date, endTime: "18:00" };
  assert.equal(validScheduleEvent(range), true);
  assert.equal(scheduleTimeForDate(range, existing.date), "16:00–18:00");
  assert.equal(validScheduleEvent({ ...range, endTime: "15:59" }), false);
});

test("reversed dates and invalid date or time values cannot be saved", () => {
  assert.equal(validScheduleEvent({ ...existing, endDate: "2027-01-30" }), false);
  assert.equal(validScheduleEvent({ ...existing, date: "2027-02-29" }), false);
  assert.equal(validScheduleEvent({ ...existing, endDate: "2027-02-29" }), false);
  assert.equal(validScheduleEvent({ ...existing, time: "12:60" }), false);
  assert.equal(validScheduleEvent({ ...existing, endTime: "24:00" }), false);
});
