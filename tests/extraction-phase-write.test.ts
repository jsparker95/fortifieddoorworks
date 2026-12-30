import assert from "node:assert/strict";
import { test } from "node:test";
import { applyPhaseWrite, planPhaseWrite } from "../lib/drawing-takeoff/phase-write";
import { emptyPhaseContent } from "../lib/types";

test("add imports new draft rows without replacing existing rows or duplicating repeat results", () => {
  const phase = emptyPhaseContent();
  phase.openings = [{ id: "existing", name: "101", width: "3/0" }];
  const additions = { openings: [
    { id: "duplicate", name: "101", width: "4/0" },
    { id: "new", name: "102", reviewState: "ai-draft" },
  ] };
  const plan = planPhaseWrite("add", phase);
  const applied = applyPhaseWrite(phase, additions, plan, "run");
  assert.deepEqual(applied.data.openings.map(row => row.id), ["existing", "new"]);
  assert.equal(applied.data.openings[0].width, "3/0");
  assert.equal(applied.data.openings[1].reviewState, "ai-draft");
  assert.equal(applyPhaseWrite(applied.data, additions, plan, "run").changed, false);
});

test("replace affects only schedules with results and preserves stable IDs for matched openings", () => {
  const phase = emptyPhaseContent();
  phase.walls = [{ id: "wall", name: "A" }];
  phase.openings = [{ id: "existing", name: "101" }, { id: "remove", name: "104" }];
  phase.milestones = { existing: { "Frames produced": "2026-08-01" } };
  const plan = planPhaseWrite("replace", phase);
  const additions = { openings: [{ id: "candidate", name: "101", width: "4/0" }], walls: [] };
  const applied = applyPhaseWrite(phase, additions, plan, "run");
  assert.deepEqual(applied.data.openings.map(row => row.id), ["existing"]);
  assert.equal(applied.data.openings[0].width, "4/0");
  assert.equal(applied.data.walls, phase.walls);
  assert.equal(applied.data.milestones, phase.milestones);
  assert.equal(applyPhaseWrite(applied.data, additions, plan, "run").changed, false);
});

test("replace keeps schedule edits made while extraction runs", () => {
  const phase = emptyPhaseContent();
  phase.walls = [{ id: "wall", name: "A" }];
  const plan = planPhaseWrite("replace", phase);
  const edited = { ...phase, walls: [{ ...phase.walls[0], name: "Edited" }] };
  const applied = applyPhaseWrite(edited, { walls: [{ id: "candidate", name: "B" }] }, plan, "run");
  assert.equal(applied.changed, false);
  assert.deepEqual(applied.skipped, ["walls"]);
  assert.equal(applied.data.walls[0].name, "Edited");
});

test("add recognizes old scoped wall labels and keeps identical codes from separate buildings", () => {
  const phase = emptyPhaseContent();
  phase.walls = [{ id: "legacy", name: "East / 2a", sourceBuilding: "East" }];
  const additions = { walls: [
    { id: "same-wall", name: "2a", sourceBuilding: "East" },
    { id: "other-building-wall", name: "2a", sourceBuilding: "West" },
  ] };
  const applied = applyPhaseWrite(phase, additions, planPhaseWrite("add", phase), "run");
  assert.deepEqual(applied.data.walls.map(row => row.id), ["legacy", "other-building-wall"]);
});
