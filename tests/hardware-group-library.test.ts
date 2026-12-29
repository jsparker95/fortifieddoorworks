import assert from "node:assert/strict";
import { test } from "node:test";
import { addHardwareGroup, canSuggestHardwareGroups, groupHardwareRows, suggestHardwareGroups, type HardwareGroupTemplate } from "../lib/hardware-group-library";
import { emptyPhaseContent } from "../lib/types";

const example: HardwareGroupTemplate = {
  id: "preset-a", name: "Exterior · Storeroom / Fire Riser", family: "STD Levers", finish: "Satin Chrome",
  source_url: "", active: true,
  components: [{ brand: "Example", component: "Hinge", qty: 3 }, { brand: "Example", component: "Lever", qty: 1, doorMod: "C" }],
};

test("fallback suggestions require completed discovery with no hardware schedule or extracted lines", () => {
  const empty = { scheduleSearch: { completed: true, schedules: [{ kind: "door" }] }, hardwareGroups: [] };
  assert.equal(canSuggestHardwareGroups(true, empty), true);
  assert.equal(canSuggestHardwareGroups(false, empty), false);
  assert.equal(canSuggestHardwareGroups(true, { ...empty, hardwareGroups: [{}] }), false);
  assert.equal(canSuggestHardwareGroups(true, { scheduleSearch: { completed: true, schedules: [{ kind: "hardware" }] } }), false);
  assert.deepEqual(suggestHardwareGroups([example], { id: "opening", room: "Fire Riser" }), [example]);
  assert.deepEqual(suggestHardwareGroups([example], { id: "opening", group: "01" }), []);
});

test("a reviewed template copies its components and links one opening using the existing stable ID", () => {
  const phase = emptyPhaseContent();
  phase.openings = [{ id: "opening", name: "101" }];
  const updated = addHardwareGroup(phase, example, "Riser", "opening");
  assert.equal(updated.openings[0].group, "Riser");
  assert.equal(updated.openings[0].id, "opening");
  assert.deepEqual(updated.hardware.map(row => [row.group, row.component, row.qty, row.reviewState]), [
    ["Riser", "Hinge", 3, "human-reviewed"], ["Riser", "Lever", 1, "human-reviewed"],
  ]);
  assert.equal(addHardwareGroup(updated, example, "riser", "opening"), updated);
  assert.throws(() => addHardwareGroup(updated, { ...example, id: "different" }, "Riser"), /already has other hardware/);
  assert.throws(() => addHardwareGroup(phase, { ...example, components: [{ ...example.components[0], qty: null }] }, "Riser"), /valid components and quantities/);
});

test("suggestions use the opening's requirements and ignore the building name prefix", () => {
  const office = { ...example, id: "office", name: "Office" };
  const panic = { ...example, id: "panic", name: "Panic Entry" };
  const opening = { id: "129", sourceBuilding: "DWORQ Office Building", group: "DWORQ Office Building / PANIC HARDWARE REQUIRED" };
  assert.deepEqual(suggestHardwareGroups([office, panic], opening), [panic]);
  assert.deepEqual(suggestHardwareGroups([office, panic], { ...opening, group: "DWORQ Office Building / /" }), []);
  assert.deepEqual(suggestHardwareGroups([office, panic], { ...opening, room: "Office", group: "" }), [office]);
});

test("component sorting keeps groups together and marks the boundaries without blank rows", () => {
  const rows = [
    { id: "1", group: "G1", component: "Z" },
    { id: "2", group: "G2", component: "B" },
    { id: "3", group: " g1 ", component: "A" },
  ];
  assert.deepEqual(groupHardwareRows(rows, { key: "component", direction: "asc" }).map(({ row, groupKey, band, startsGroup }) => [row.id, groupKey, band, startsGroup]), [
    ["3", "g1", 0, true], ["1", "g1", 0, false], ["2", "g2", 1, true],
  ]);
});
