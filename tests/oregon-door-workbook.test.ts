import { test } from "node:test";
import assert from "node:assert/strict";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { fillOregonOrderWorkbook } from "../lib/oregon-door-workbook";
import { newProject } from "../lib/types";

test("Oregon Door export fills verified net values and preserves the other template sheets", () => {
  const project = newProject();
  project.name = "A & B";
  const phase = project.data.phases![0];
  phase.data.openings = [{ id: "a", name: "103A", width: "3/0", height: "7/0", hand: "", fire: "20 min", doorType: "A" }];
  phase.data.woodDoorOrders = [{ openingId: "a", manufacturer: "Oregon Door", species: "", grade: "", cut: "", finish: "",
    core: "", thickness: "", glazing: "", notes: "", netWidth: "35.75", orderQuantity: "2" }];
  const xml = '<c r="C6"/><c r="I11"/><c r="B19"/><c r="B26"/><c r="C26" s="1"/><c r="E26"/><c r="N26"/><c r="A27" s="2" t="s"><v>14</v></c><c r="C27"/>';
  const workbook = zipSync({ "xl/worksheets/sheet1.xml": strToU8(xml), "xl/worksheets/sheet2.xml": strToU8("preserved") });
  const filled = unzipSync(fillOregonOrderWorkbook(workbook, project));
  const sheet = strFromU8(filled["xl/worksheets/sheet1.xml"]);
  assert.match(sheet, /C26" s="1"><v>35\.75<\/v>/);
  assert.match(sheet, /B26"><v>2<\/v>/);
  assert.match(sheet, /A &amp; B/);
  assert.match(sheet, /103A/);
  assert.match(sheet, /<c r="E26"\/>/);
  assert.equal(strFromU8(filled["xl/worksheets/sheet2.xml"]), "preserved");
});
