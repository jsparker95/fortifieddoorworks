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

test("saved drafts use plan wall and door labels without losing opening lookups or source keys", () => {
  const phase = emptyPhaseContent();
  const stamp = { sourceDocumentId: "permit", sourceBuilding: "Office" };
  const input = {
    walls: [{ id: "wall", name: "Office / 16", sourceCandidateKey: "source-wall", ...stamp }],
    doorTypes: [{ id: "type", name: "Office / DT-2", sourceCandidateKey: "source-door", ...stamp }],
    openings: [{ id: "opening", name: "101A", wall: "Office / 16", doorType: "Office / DT-2", group: "Office / Closer", ...stamp }],
  };
  const plan = planPhaseWrite("add", phase);
  const applied = applyPhaseWrite(phase, input, plan, "run");
  assert.equal(applied.data.walls[0].name, "16");
  assert.equal(applied.data.doorTypes[0].name, "DT-2");
  assert.equal(applied.data.doorTypes[0].sourceCandidateKey, "source-door");
  assert.equal(applied.data.openings[0].wall, "16");
  assert.equal(applied.data.openings[0].doorType, "DT-2");
  assert.equal(applied.data.openings[0].group, "Office / Closer");
  const rerun = applyPhaseWrite(applied.data, { doorTypes: [{ ...input.doorTypes[0], sourceCandidateKey: "new-source" }] }, plan, "next");
  assert.equal(rerun.changed, false);
});

test("duplicate plan labels from different buildings retain distinct opening lookups", () => {
  const phase = emptyPhaseContent();
  const input = {
    doorTypes: ["Office", "Shop"].map(building => ({
      id: building, name: `${building} / DT-2`, sourceBuilding: building, sourceDocumentId: "permit",
    })),
    openings: ["Office", "Shop"].map(building => ({
      id: building, name: "101A", doorType: `${building} / DT-2`, sourceBuilding: building,
    })),
  };
  const applied = applyPhaseWrite(phase, input, planPhaseWrite("add", phase), "run");
  assert.deepEqual(applied.data.doorTypes.map(row => row.name), ["Office / DT-2", "Shop / DT-2"]);
  assert.deepEqual(applied.data.openings.map(row => row.doorType), ["Office / DT-2", "Shop / DT-2"]);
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
