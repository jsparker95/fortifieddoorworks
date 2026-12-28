import assert from "node:assert/strict";
import test from "node:test";
import { scheduleCoversDate, scheduleTimeForDate, validScheduleEvent, type PhaseScheduleEvent } from "../lib/phase-schedule";

const existing: PhaseScheduleEvent = {
  id: "delivery",
  activity: "Delivery",
  date: "2027-01-31",
  time: "16:00",
  notes: "",
};

test("existing date-only and timed entries stay valid and occupy a single day", () => {
  assert.equal(validScheduleEvent(existing), true);
  assert.equal(validScheduleEvent({ ...existing, time: "" }), true);
  assert.equal(scheduleCoversDate(existing, "2027-01-31"), true);
  assert.equal(scheduleCoversDate(existing, "2027-02-01"), false);
  assert.equal(scheduleTimeForDate(existing, "2027-01-31"), "16:00");
});

test("a work range covers both endpoints and intervening dates across months", () => {
  const range = { ...existing, endDate: "2027-02-02", endTime: "08:00" };
  assert.equal(validScheduleEvent(range), true);
  assert.equal(validScheduleEvent({ ...range, time: "", endTime: "" }), true);
  for (const day of ["2027-01-31", "2027-02-01", "2027-02-02"]) {
    assert.equal(scheduleCoversDate(range, day), true);
  }
  assert.equal(scheduleCoversDate(range, "2027-01-30"), false);
  assert.equal(scheduleCoversDate(range, "2027-02-03"), false);
  assert.equal(scheduleTimeForDate(range, "2027-01-31"), "16:00");
  assert.equal(scheduleTimeForDate(range, "2027-02-01"), "");
  assert.equal(scheduleTimeForDate(range, "2027-02-02"), "until 08:00");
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
