import { test } from "node:test";
import assert from "node:assert/strict";
import { mapAnalysisToPhaseRows, mergePhaseCandidateRows, phaseHasTakeoffData } from "../lib/drawing-takeoff/phase-import";
import type { Row } from "../lib/types";

test("maps extracted schedule and hardware fields into phase tab rows as AI drafts", () => {
  const rows = mapAnalysisToPhaseRows("doc-1", {
    openings: [{ mark: "101A", width: "3'-0\"", handing: "RH", quantity: "2", sourcePage: 8, evidence: "Door schedule" }],
    walls: [{ code: "W1", finishedThickness: "6\"", layers: ["GWB", "stud"], sourcePage: 7, evidence: "Wall schedule" }],
    doorTypes: [{ code: "D1", material: "HM", manufacturer: "Acme", sourcePage: 8, evidence: "Door type" }],
    hardwareGroups: [{ group: "01", component: "Hinge", quantity: 3, sourcePage: 9, evidence: "Hardware set" }],
  });

  assert.equal(rows.openings?.[0].name, "101A");
  assert.equal(rows.openings?.[0].qty, "2");
  assert.equal(rows.openings?.[0].handing, undefined);
  assert.equal(rows.walls?.[0].size, "");
  assert.equal(rows.walls?.[0].finishedThickness, "6\"");
  assert.equal(rows.walls?.[0].frameDepthReviewRequired, true);
  assert.equal(rows.walls?.[0].layers, "GWB / stud");
  assert.equal(rows.doorTypes?.[0].brand, "Acme");
  assert.equal(rows.hardware?.[0].component, "Hinge");
  assert.equal(rows.hardware?.[0].qty, 3);
  for (const list of Object.values(rows)) {
    assert.equal(list?.[0].reviewState, "ai-draft");
    assert.equal(list?.[0].sourceDocumentId, "doc-1");
    assert.ok(list?.[0].sourceCandidateKey);
  }
});

test("re-analysis refreshes an AI draft once and leaves reviewed values untouched", () => {
  const original = mapAnalysisToPhaseRows("doc-1", {
    openings: [{ mark: "101A", width: "3'-0\"", quantity: "1", sourcePage: 8, evidence: "Old read", confidence: 0.6 }],
  }).openings![0];
  const revised = mapAnalysisToPhaseRows("doc-1", {
    openings: [{ mark: "101A", width: "3'-6\"", quantity: "2", sourcePage: 8, evidence: "New read", confidence: 0.9 }],
  }).openings![0];
  const updated = mergePhaseCandidateRows([original], [revised]);
  assert.equal(updated.length, 1);
  assert.equal(updated[0].id, original.id);
  assert.equal(updated[0].width, "3'-6\"");
  assert.equal(updated[0].qty, "2");

  const reviewed = { ...updated[0], reviewState: "human-reviewed", width: "3'-4\"" } as Row;
  const preserved = mergePhaseCandidateRows([reviewed], [revised]);
  assert.equal(preserved.length, 1);
  assert.equal(preserved[0].width, "3'-4\"");
});

test("keeps the same mark from separate source sheets as separate candidates", () => {
  const rows = mapAnalysisToPhaseRows("doc-1", {
    openings: [
      { mark: "101A", quantity: "1", sourcePage: 8, evidence: "Plan north wing" },
      { mark: "101A", quantity: "1", sourcePage: 9, evidence: "Plan south wing" },
    ],
  }).openings!;
  assert.notEqual(rows[0].sourceCandidateKey, rows[1].sourceCandidateKey);
  assert.equal(mergePhaseCandidateRows([], rows).length, 2);
});

test("allows automatic import only when all four takeoff tabs are empty", () => {
  assert.equal(phaseHasTakeoffData({ openings: [], walls: [], doorTypes: [], hardware: [] }), false);
  assert.equal(phaseHasTakeoffData(undefined), false);
  for (const kind of ["openings", "walls", "doorTypes", "hardware"] as const) {
    assert.equal(phaseHasTakeoffData({ openings: [], walls: [], doorTypes: [], hardware: [], [kind]: [{ id: "existing" }] }), true);
  }
});

test('a real type definition replaces its schedule reference without duplicating it or overwriting reviewed work',()=>{
 const placeholder=mapAnalysisToPhaseRows('doc',{doorTypes:[{code:'DAYTON / A',sourcePage:13,sourcePlaceholder:true}]}).doorTypes![0];
 const definition=mapAnalysisToPhaseRows('doc',{doorTypes:[{code:'DAYTON / A',sourcePage:14,material:'HM'}]}).doorTypes![0];
 const merged=mergePhaseCandidateRows([placeholder],[definition]);
 assert.equal(merged.length,1); assert.equal(merged[0].id,placeholder.id); assert.equal(merged[0].material,'HM');
 assert.equal(mergePhaseCandidateRows(merged,[placeholder])[0].material,'HM');
 const reviewed={...placeholder,reviewState:'human-reviewed',material:'WOOD'};
 assert.equal(mergePhaseCandidateRows([reviewed],[definition])[0].material,'WOOD');
});

test("publishes only the printed wall label and preserves legacy candidate identity", () => {
  const sourceBuilding = "THE LEARNING EXPERIENCE";
  const source = { sourcePage: 45, sourceBuilding };
  const rows = mapAnalysisToPhaseRows("doc", {
    walls: [{ ...source, code: "2a" }, { ...source, code: "Rated Shaft Wall" }, { ...source, code: "A / B" }],
    openings: [{ ...source, mark: "101", wallType: "THE LEARNING EXPERIENCE / 2a" }],
  });
  const walls = rows.walls!;
  assert.deepEqual(walls.map(row => row.name), ["2a", "Rated Shaft Wall", "A / B"]);
  assert.equal(walls[0].sourceBuilding, sourceBuilding);
  assert.equal(walls[0].sourceCandidateKey, "doc:walls:the learning experience / 2a:p45");
  assert.equal(rows.openings?.[0].wall, "2a");
  const oldDraft = { ...walls[0], id: "saved", name: "THE LEARNING EXPERIENCE / 2a" };
  const merged = mergePhaseCandidateRows([oldDraft], [walls[0]]);
  assert.deepEqual(merged.map(({ id, name }) => ({ id, name })), [{ id: "saved", name: "2a" }]);
});
