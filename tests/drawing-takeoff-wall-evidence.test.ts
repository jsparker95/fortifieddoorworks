import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { inventoryWallNotes, reconcileWallNotes } from "../lib/drawing-takeoff/wall-evidence";
import { mapAnalysisToPhaseRows, mergePhaseCandidateRows } from "../lib/drawing-takeoff/phase-import";
import type { PageIndex } from "../lib/drawing-takeoff/indexing";

for (const page of [12, 26]) test(`partition page ${page} keeps notes with their own diagram`, () => {
  const source = JSON.parse(fs.readFileSync(`tests/fixtures/schedules/rockingham-walls-${page}.json`, "utf8"));
  const rows = inventoryWallNotes(source);
  assert.deepEqual(rows.map(row => row.code), [...Array.from({ length: 11 }, (_, index) => `W${index + 1}`), ...(page === 26 ? ["2F"] : [])]);
  assert.equal(rows.find(row => row.code === "W7")?.description, "N/A");
  const exterior = rows.find(row => row.code === "W8")!;
  assert.equal(exterior.layers.length, 6);
  assert.match(exterior.description, /8" GIRT/);
  assert.match(exterior.description, /4" MANUFACTURED STONE/);
  assert.doesNotMatch(exterior.description, /CMU/);
  assert.match(rows.find(row => row.code === "W9")!.description, /THERMAWALL SHADOWLINE/);
  assert.match(rows.find(row => row.code === "W10")!.description, /SHADOWALL/);
  assert.ok(rows.every(row => row.finishedThickness === ""));
  assert.match(rows.find(row => row.code === "W2")!.description, page === 12 ? /30 MIN/ : /1-HR/);
  assert.ok(rows.every(row => row.sourcePage === page));
  if (page === 26) {
    const firewall = rows.find(row => row.code === "2F")!;
    assert.match(firewall.description, /FIRE WALL.*2-HR/);
    assert.match(firewall.description, /8" CMU/);
    assert.doesNotMatch(firewall.description, /GIRT|MANUFACTURED STONE/);
    assert.equal(reconcileWallNotes(source, [{ ...firewall, code: "FIRE WALL" }]).length, 12);
  }
});

test("corrected wall drafts retain IDs and reviewed values; unknown layouts retain visual output", () => {
  const source = JSON.parse(fs.readFileSync("tests/fixtures/schedules/rockingham-walls-12.json", "utf8"));
  const prior = { code: "W7", description: "Misassigned exterior wall", finishedThickness: '8"', layers: [], sourcePage: 12, evidence: "W7", confidence: 0.8 };
  const extra = { ...prior, code: "FIRE WALL" };
  const fixed = reconcileWallNotes(source, [prior, extra]);
  assert.ok(fixed.some(row => row.code === "FIRE WALL"));
  const old = mapAnalysisToPhaseRows("doc", { walls: [prior] }).walls![0];
  const incoming = mapAnalysisToPhaseRows("doc", { walls: fixed.filter(row => row.code === "W7") }).walls!;
  const merged = mergePhaseCandidateRows([old], incoming);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].id, old.id);
  assert.equal(merged[0].description, "N/A");
  const reviewed = { ...old, reviewState: "human-reviewed" };
  assert.deepEqual(mergePhaseCandidateRows([reviewed], incoming), [reviewed]);
  assert.deepEqual(reconcileWallNotes({ ...source, boxes: [] }, [prior]), [prior]);
});

test("a wall type uses the numbered diagram caption beside its detail bubble", () => {
  const page: PageIndex = { page: 2, width: 500, height: 600, rotation: 0, lines: [], text: "", boxes: [
    { text: "A0", x: 20, y: 210, width: 18, height: 14 },
    { text: "WALL TYPE #16", x: 39, y: 201, width: 95, height: 14 },
    { text: "A5", x: 300, y: 210, width: 18, height: 14 },
    { text: "WALL TYPE #1", x: 319, y: 201, width: 95, height: 14 },
  ] };
  const generated = ["A0", "A5", "A2"].map(code => ({
    code, description: "Metal studs", finishedThickness: "", layers: [], sourcePage: 2, evidence: code, confidence: .9,
  }));
  assert.deepEqual(reconcileWallNotes(page, generated).map(row => row.code), ["16", "1", "A2"]);
  assert.equal(reconcileWallNotes(page, generated)[0].description, "Metal studs");
});
