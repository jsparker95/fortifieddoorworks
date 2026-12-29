import assert from "node:assert/strict";
import { test } from "node:test";
import { makeSplit, normalizeProject, persistActivePhase } from "../lib/phases";
import { applyHardwareGroupAliases } from "../lib/project-hardware-groups";
import { derive } from "../lib/production";
import { emptyPhaseContent, newProject } from "../lib/types";

test("older phases get unique short IDs without mixing hardware from different sources", () => {
  const project = newProject();
  project.name = "Harmons";
  project.building = "Main";
  const first = project.data.phases![0];
  first.data.hardware = [
    { id: "hinge", group: "Harmons / Phase 1 / Main / 2", component: "Hinge", qty: 3 },
    { id: "latch", sourceBuilding: "Annex", group: "Annex / 2", component: "Latch", qty: 1 },
    { id: "lever", group: "Storage / Riser", component: "Lever", qty: 1 },
  ];
  first.data.openings = [
    { id: "first", name: "101", group: "Harmons / Phase 1 / Main / 2" },
    { id: "second", name: "102", group: "Annex / 2" },
  ];
  const second = {
    id: "phase-2", createdAt: first.createdAt, name: "Phase 2",
    data: { ...emptyPhaseContent(), hardware: [{ id: "existing", group: "2-2" }, { id: "closer", group: "2", component: "Closer" }] },
  };
  project.data.phases!.push(second);

  const normalized = normalizeProject(project);
  assert.deepEqual(normalized.data.phases!.map(phase => phase.data.hardware.map(row => row.group)), [
    ["2", "2-3", "Storage / Riser"], ["2-2", "2-4"],
  ]);
  assert.deepEqual(normalized.data.openings.map(row => row.group), ["2", "2-3"]);
  assert.deepEqual(derive(normalized.data).hardware.map(row => row.lineQty), [3, 1, 0]);
  assert.deepEqual(normalizeProject(normalized), normalized);
  const replayed = applyHardwareGroupAliases(normalized.data, {
    hardware: [{ id: "new", group: "ANNEX / 2" }],
    openings: [{ id: "opening", group: "Harmons / Phase 1 / Main / 2" }],
  });
  assert.equal(replayed.hardware?.[0].group, "2-3");
  assert.equal(replayed.openings?.[0].group, "2");
});

test("saving a duplicate assigns a new ID in the edited phase", () => {
  const project = newProject();
  const first = project.data.phases![0];
  project.data.phases!.push({
    id: "phase-2", createdAt: first.createdAt, name: "Phase 2",
    data: { ...emptyPhaseContent(), hardware: [{ id: "existing", group: "H-1" }] },
  });
  project.data.hardware = [{ id: "new", group: "h-1" }];
  project.data.openings = [{ id: "frame", group: "H-1" }];
  const saved = persistActivePhase(project.data);
  assert.equal(saved.phases![1].data.hardware[0].group, "H-1");
  assert.equal(saved.hardware[0].group, "h-1-2");
  assert.equal(saved.openings[0].group, "h-1-2");
});

test("splitting a phase keeps each replacement phase's frame and hardware IDs linked", () => {
  const project = newProject();
  project.data.openings = [{ id: "a", name: "101", group: "2" }, { id: "b", name: "102", group: "2" }];
  project.data.hardware = [{ id: "hinge", group: "2", component: "Hinge", qty: 3 }];
  const split = makeSplit(project, "First", "Second", ["b"]);
  assert.deepEqual(split.data.phases!.map(phase => [phase.data.openings[0].group, phase.data.hardware[0].group]), [
    ["2", "2"], ["2-2", "2-2"],
  ]);
  assert.equal(split.data.hardware[0].group, "2-2");
});
