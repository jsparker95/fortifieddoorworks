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

test("component sorting keeps groups together and marks the boundaries without blank rows", () => {
  const rows = [
    { id: "1", group: "G1", component: "Z" },
    { id: "2", group: "G2", component: "B" },
    { id: "3", group: "G1", component: "A" },
  ];
  assert.deepEqual(groupHardwareRows(rows, { key: "component", direction: "asc" }).map(({ row, band, startsGroup }) => [row.id, band, startsGroup]), [
    ["3", 0, false], ["1", 0, false], ["2", 1, true],
  ]);
});
