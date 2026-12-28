import assert from "node:assert/strict";
import test from "node:test";
import { makeSplit, normalizeProject, persistActivePhase, selectPhase } from "../lib/phases";
import { newProject } from "../lib/types";

test("project fulfillment options default off for new projects", () => {
  const project = newProject();
  assert.equal(project.data.delivering, false);
  assert.equal(project.data.installing, false);
});

test("project fulfillment options survive normalization, phase changes, saves, and splits", () => {
  const project = newProject();
  const phase = project.data.phases![0];
  project.data.delivering = true;
  project.data.installing = true;
  project.data.openings = [
    { id: "A", name: "A" },
    { id: "B", name: "B" },
  ];
  phase.data.openings = structuredClone(project.data.openings);

  const selected = selectPhase(project, phase.id);
  assert.equal(selected.data.delivering, true);
  assert.equal(selected.data.installing, true);

  const saved = persistActivePhase(selected.data);
  assert.equal(saved.delivering, true);
  assert.equal(saved.installing, true);

  const normalized = normalizeProject({ ...project, data: saved });
  assert.equal(normalized.data.delivering, true);
  assert.equal(normalized.data.installing, true);

  const split = makeSplit(normalized, "North", "South", ["B"]);
  assert.equal(split.data.delivering, true);
  assert.equal(split.data.installing, true);
});

test("explicit Will Call survives a split and ambiguous legacy combinations require a selection", async () => {
  const { projectFulfillment } = await import("../lib/project-fulfillment");
  const project = newProject();
  assert.equal(projectFulfillment(project.data), undefined);
  assert.equal(projectFulfillment({ installing: true, delivering: true }), undefined);
  assert.equal(projectFulfillment({ installing: true }), "Install");
  assert.equal(projectFulfillment({ delivering: true }), "Deliver");
  project.data.fulfillmentMode = "Will Call";
  const phase = project.data.phases![0];
  project.data.openings = Array.from({ length: 36 }, (_, index) => ({ id: String(index), name: String(index) }));
  phase.data.openings = structuredClone(project.data.openings);
  const split = makeSplit(project, "A", "B", ["31", "32", "33", "34", "35"]);
  assert.deepEqual(split.data.phases!.map((item) => item.data.openings.length), [31, 5]);
  assert.equal(selectPhase(split, split.data.phases![1].id).data.fulfillmentMode, "Will Call");
});
