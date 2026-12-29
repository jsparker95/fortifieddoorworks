import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { derive, hardwareReviewRows, phaseReviewCounts, phaseScheduleRows } from "../lib/production";
import { emptyData, Project } from "../lib/types";
import { fields } from "../lib/fields";
import { normalizeProject, replacePhaseRow } from "../lib/phases";
import { scheduleColumns } from "../lib/phase-schedule-columns";
function sample() {
  const d = emptyData();
  d.walls = [{ id: "w", name: "W1", size: "575" }];
  d.doorTypes = [
    {
      id: "t",
      name: "WD",
      brand: "Oregon",
      material: "PSWO Door",
      window: "",
      fire: "45 Min",
    },
  ];
  d.hardware = [
    {
      id: "h",
      group: "1",
      brand: "A",
      component: "Hinge",
      qty: 3,
      frameMod: "EPT",
      doorMod: "MB",
      doorPrep: "",
      veSelected: false,
      veBrand: "B",
      veComponent: "Alternate hinge",
    },
  ];
  d.openings = [
    {
      id: "o",
      name: "101",
      width: "3/0",
      height: "7/0",
      wall: "W1",
      handing: "L",
      doorType: "WD",
      fire: "20 Min",
      group: "1",
    },
  ];
  return d;
}
test("saved drafts appear in review counts while production stays unchanged", () => {
  const data = sample();
  data.openings.push({ id: "draft", name: "102", reviewState: "ai-draft" }, { id: "excluded-draft", name: "103", reviewState: "ai-draft", deleted: true });
  data.hardware.push({ id: "draft-hardware", component: "Hinge", reviewState: "ai-draft" });
  const counts = phaseReviewCounts(data);
  assert.equal(counts.openings, 2);
  assert.equal(counts.drafts.openings, 1);
  assert.equal(counts.totalDrafts, 2);
  assert.equal(derive(data).frames.length, 1);
});
test("saved wall assembly and door type notes are exposed for review", () => {
  const data = sample();
  for (const key of ["description", "layers"]) assert.equal(fields("walls", data, []).find(field => field.key === key)?.type, "textarea");
  assert.equal(fields("doorTypes", data, []).find(field => field.key === "description")?.type, "textarea");
});
test("opening inputs produce frame, door and hardware output", () => {
  const r = derive(sample());
  assert.equal(r.frames[0].partName, "3070 575 L EPT ");
  assert.equal(r.doors[0].fire, "45 Min");
  assert.equal(r.hardwareTakeoff[0].count, 3);
  assert.equal(r.warnings.length, 0);
});
test("hardware alternatives switch brand/component without altering quantities", () => {
  const d = sample();
  d.hardware[0].veSelected = true;
  const r = derive(d);
  assert.deepEqual(r.hardwareTakeoff, [
    { brand: "B", name: "Alternate hinge", count: 3 },
  ]);
});
test("excluded openings consistently leave takeoff, hardware and progress", () => {
  const d = sample();
  d.openings.push({
    ...d.openings[0],
    id: "excluded",
    name: "102",
    deleted: true,
  });
  assert.equal(derive(d).hardwareTakeoff[0].count, 3);
  assert.equal(derive(d).frameTakeoff[0].count, 1);
});
test("AI draft rows stay out of takeoff until reviewed", () => {
  const d = sample();
  d.openings[0].reviewState = "ai-draft";
  d.walls[0].reviewState = "ai-draft";
  d.doorTypes[0].reviewState = "ai-draft";
  d.hardware[0].reviewState = "ai-draft";
  d.openings.push(
    { id: "unnamed", group: "1", deleted: false, qty: 10 },
    { id: "deleted", name: "102", group: "1", deleted: true },
    { id: "different-group", name: "103", group: "2", reviewState: "ai-draft" },
  );
  const r = derive(d);
  assert.equal(r.frames.length, 0);
  assert.equal(r.doors.length, 0);
  assert.equal(r.hardwareTakeoff.length, 0);
  const [draftRow] = hardwareReviewRows(d);
  assert.equal(draftRow.id, "h");
  assert.equal(draftRow.reviewState, "ai-draft");
  assert.equal(draftRow.frameCount, 2);
  assert.equal(draftRow.lineQty, 6);
  assert.equal(d.hardware[0].reviewState, "ai-draft");
  d.hardware[0].reviewState = "human-reviewed";
  const [reviewedRow] = hardwareReviewRows(d);
  assert.equal(reviewedRow.frameCount, 2);
  assert.equal(reviewedRow.lineQty, 6);
  assert.equal(derive(d).hardware[0].frameCount, 0);
});
test("groups are not limited to 57 and progress follows stable opening ids", () => {
  const d = sample();
  d.openings = Array.from({ length: 300 }, (_, i) => ({
    ...d.openings[0],
    id: String(i),
    name: String(i),
    width: String(i),
  }));
  d.milestones["299"] = { "Frames produced": "2026-09-23" };
  const r = derive(d);
  assert.equal(r.frameTakeoff.length, 300);
  assert.equal(r.hardwareTakeoff[0].count, 900);
  assert.equal(r.frames.length, 300);
});
test("missing door rating falls back to opening rating", () => {
  const d = sample();
  d.doorTypes[0].fire = "";
  assert.equal(derive(d).doors[0].fire, "20 Min");
});
test("schedule rows use workbook lookups while production keeps opening-specific overrides", () => {
  const data = sample();
  data.openings[0] = {
    ...data.openings[0], wall: "w1", doorType: "wd", sourceDocumentId: "pdf", doorMaterial: "Drawing material",
  };
  data.openings.push({
    ...data.openings[0], id: "excluded", name: "102", deleted: true, doorType: "NA",
  });
  data.doorTypes[0].window = "Lite";
  data.doorTypes[0].pr = "Special";
  data.hardware[0].doorPrep = "PREP";
  data.hardware.push({ id: "draft-hw", group: "1", frameMod: "Draft mod", reviewState: "ai-draft" });

  const schedule = phaseScheduleRows(data);
  assert.equal(schedule.frames[0].depth, "575");
  assert.equal(schedule.frames[0].accessories, "EPT Draft mod");
  assert.equal(schedule.doors[0].material, "PSWO Door");
  assert.equal(schedule.doors[0].fire, "45 Min");
  assert.equal(schedule.doors[0].window, "Lite");
  assert.equal(schedule.doors[0].pr, "Special");
  assert.equal(schedule.doors[0].partName, "PSWO Door 3070 L MB Lite 45 Min PREP");
  assert.equal(schedule.doors[1].fire, "20 Min");
  assert.equal(schedule.doors[1].material, "");
  assert.equal(schedule.doors[1].deleted, true);

  const production = derive(data);
  assert.equal(production.frames[0].accessories, "EPT");
  assert.equal(production.doors[0].material, "Drawing material");
  assert.equal(production.doors[0].fire, "20 Min");
  assert.equal(production.hardware[0].frameCount, 1);
  assert.equal(production.hardware[0].lineQty, 3);
});

test("renaming wall and door type records updates existing opening dropdown values", () => {
  const data = sample();
  data.openings[0].wall = "w1";
  data.openings[0].doorType = "wd";
  const wall = data.walls[0];
  const type = data.doorTypes[0];
  const renamedWall = replacePhaseRow(data, "walls", wall, { ...wall, name: "W2" });
  const renamedBoth = replacePhaseRow(renamedWall, "doorTypes", type, { ...type, name: "DT-2" });
  assert.equal(renamedBoth.openings[0].wall, "W2");
  assert.equal(renamedBoth.openings[0].doorType, "DT-2");
  assert.deepEqual(fields("openings", renamedBoth, []).find((field) => field.key === "wall")?.options, ["W2", "NA"]);
  assert.deepEqual(fields("openings", renamedBoth, []).find((field) => field.key === "doorType")?.options, ["DT-2", "NA"]);
  assert.equal(phaseScheduleRows(renamedBoth).frames[0].depth, "575");
});

test("warns on unresolved references and duplicate marks", () => {
  const d = sample();
  d.openings.push({ ...d.openings[0], id: "duplicate" });
  d.openings[0].wall = "missing";
  assert.ok(derive(d).warnings.some((w) => w.includes("wall type is missing")));
  assert.ok(derive(d).warnings.some((w) => w.includes("duplicate opening")));
});
test(
  "real source workbooks match headline quantities",
  { skip: !existsSync("local-data/seed.json") },
  () => {
    const { projects } = JSON.parse(
      readFileSync("local-data/seed.json", "utf8"),
    ) as { projects: Project[] };
    for (const p of projects) {
      const r = derive(p.data);
      const source = JSON.parse(
        readFileSync(`discovery/${p.source_id}.json`, "utf8"),
      );
      const row = source.sheets.find(
        (s: any) => s.properties.title === "Takeoff",
      ).data[0].rowData[0].values;
      assert.equal(
        r.frameTakeoff.reduce((n, r) => n + r.count, 0),
        Number(row[2].formattedValue),
        p.name + " frames",
      );
      assert.equal(
        r.doorTakeoff.reduce((n, r) => n + r.count, 0),
        Number(row[6].formattedValue),
        p.name + " doors",
      );
      assert.equal(
        r.hardwareTakeoff.reduce((n, r) => n + r.count, 0),
        Number(row[11].formattedValue),
        p.name + " hardware",
      );
    }
  },
);
test(
  "real source part names and grouped takeoffs match",
  { skip: !existsSync("local-data/seed.json") },
  () => {
    const { projects } = JSON.parse(
      readFileSync("local-data/seed.json", "utf8"),
    ) as { projects: Project[] };
    for (const p of projects) {
      const d = derive(p.data);
      const src = JSON.parse(
        readFileSync(`discovery/${p.source_id}.json`, "utf8"),
      );
      const rows = (s: string) =>
        src.sheets
          .find((sh: any) => sh.properties.title === s)
          .data[0].rowData.map((r: any) =>
            (r.values || []).map((c: any) => c.formattedValue || ""),
          );
      for (const [tab, list, index] of [
        ["Frames", d.frames, 17],
        ["Doors", d.doors, 13],
      ] as const) {
        for (const row of rows(tab)
          .slice(1)
          .filter((r: string[]) => r[0] && r[0] !== "0")) {
          const actual = list.find((r) => r.name === row[0]);
          assert.equal(
            actual?.partName,
            row[index],
            `${p.name} ${tab} ${row[0]}`,
          );
        }
      }
    }
  },
);
import { parseTable } from "../lib/tabular";
test("pasted CSV preserves quoted components, newlines and empty cells", () => {
  assert.deepEqual(
    parseTable(
      'name,component,qty\r\n101,"Hinge, 26D",3\r\n102,"Multi\nline",',
    ),
    [
      ["name", "component", "qty"],
      ["101", "Hinge, 26D", "3"],
      ["102", "Multi\nline", ""],
    ],
  );
  assert.deepEqual(parseTable("name\twidth\n101\t3/0"), [
    ["name", "width"],
    ["101", "3/0"],
  ]);
  assert.throws(() => parseTable('a,b\n"unclosed'));
});

test("Frames resolves catalog anchors and height quantities from the linked wall", () => {
  const data = sample();
  data.walls = [
    { id: "concrete", name: "W1", size: "5-3/4", finishedThickness: "5-1/2", description: "Poured concrete" },
    { id: "stud", name: "W2", size: "7-1/4", layers: "Metal studs; gypsum board" },
    { id: "ambiguous", name: "W3", size: "6", description: "Concrete or stud" },
  ];
  const frame = data.openings[0];
  data.openings = [
    { ...frame, id: "std", frameType: "STD", height: "6/8", qty: "12 per source" },
    { ...frame, id: "slv", frameType: "PD", height: "7′-0″" },
    { ...frame, id: "lag", frameType: "PD", wall: "W2", height: '96"' },
    { ...frame, id: "unknown", frameType: "PD", wall: "W3", height: "7/2" },
    { ...frame, id: "cpd", frameType: "CPD", height: "8/0" },
    { ...frame, id: "manual", frameType: "PD", anchor: "BLT", anchorQty: 3 },
  ];
  const catalog = ["STD", "SLV", "LAG", "BLT", "SLF", "Caps"].map(value => ({ id: value, category: "Anchors", value, description: "", is_standard: value === "STD" }));
  const frames = phaseScheduleRows(data, catalog).frames;
  assert.deepEqual(frames.map(row => [row.anchor, row.anchorQty]), [
    ["STD", 6], ["STD", 6], ["STD", 8], ["STD", 8], ["STD", 8], ["BLT", 3],
  ]);
  assert.equal(frames[0].qty, "12 per source");
  assert.ok(derive(data, catalog).anchorTakeoff.some(row =>
    row.name === "STD" && row.size === "5-3/4" && row.count === 20));
  assert.ok(!derive(data, catalog).anchorTakeoff.some(row => row.name === "Caps"));
  assert.equal(phaseScheduleRows(data, []).frames[1].anchor, "");
  const changed = catalog.map(row => ({ ...row, is_standard: row.value === "LAG" }));
  assert.equal(phaseScheduleRows(data, changed).frames[3].anchor, "LAG");
  assert.equal(phaseScheduleRows(data, changed).frames[3].anchorQty, 8);
});

test("Frames uses the mounting method catalog and preserves saved notes", () => {
  const data = sample();
  const frame = { ...data.openings[0], notes: "Existing fabrication note" };
  data.openings = [frame];
  const catalogs = [
    { id: "mount", category: "Mounting Methods", value: "Catalog method", description: "" },
    { id: "anchor", category: "Anchors", value: "STD", description: "" },
  ];
  const methodField = (entries: typeof catalogs) => fields("openings", data, entries).find(field => field.key === "mountingMethod");
  assert.deepEqual(methodField(catalogs)?.options, ["Catalog method"]);
  assert.deepEqual(methodField([])?.options, []);
  assert.equal(methodField(catalogs)?.catalogOnly, true);
  assert.equal(scheduleColumns.openings.find(column => column.key === "mountingMethod")?.label, "Mounting Method");
  assert.ok(!scheduleColumns.openings.some(column => column.key === "notes"));
  assert.equal(fields("openings", data, catalogs).find(field => field.key === "notes")?.type, "textarea");
  const updated = replacePhaseRow(data, "openings", frame, { ...frame, mountingMethod: "Catalog method" });
  const [scheduled] = phaseScheduleRows(updated).frames;
  assert.equal(scheduled.mountingMethod, "Catalog method");
  assert.equal(scheduled.notes, frame.notes);
});

test("Frame Ad uses the selected hardware catalog components and Frames inherits a missing rating", () => {
  const data = sample();
  data.openings[0].fire = "";
  data.hardware[0].componentSelection = "Matching Hinge";
  data.hardware.push({ id: "second", group: "1", component: "Closer" });
  const catalogs = [
    { id: "1", category: "Hardware components", value: "Matching Hinge", description: "", accessory: "EPT" },
    { id: "2", category: "Hardware components", value: "Closer", description: "", accessory: "Reinforce" },
  ];
  const frame = phaseScheduleRows(data, catalogs).frames[0];
  assert.equal(frame.accessories, "EPT Reinforce");
  assert.equal(frame.fire, "45 Min");
  assert.equal(hardwareReviewRows(data)[0].selectedComponent, "Matching Hinge");
});

test("loads existing extracted labels and resolves repeated wall codes by source building", () => {
  const data = sample();
  data.walls = [
    { id: "east", name: "East / 2a", size: "575", sourceBuilding: "East", sourceDocumentId: "doc" },
    { id: "west", name: "2a", size: "725", sourceBuilding: "West", sourceDocumentId: "doc" },
    { id: "manual", name: "East / 3" },
  ];
  data.openings = [
    { ...data.openings[0], id: "101", wall: "East / 2a", sourceBuilding: "East", sourceDocumentId: "doc" },
    { ...data.openings[0], id: "102", name: "102", wall: "2a", sourceBuilding: "West", sourceDocumentId: "doc" },
  ];

  const phase = { id: "phase-1", name: "Phase 1", createdAt: "2026-12-29", data };
  const normalized = normalizeProject({ data: { ...data, phases: [phase], activePhaseId: phase.id } } as Project).data;
  assert.deepEqual(normalized.walls.map(row => row.name), ["2a", "2a", "East / 3"]);
  assert.deepEqual(normalized.openings.map(row => row.wall), ["2a", "2a"]);
  assert.deepEqual(phaseScheduleRows(normalized).frames.map(frame => frame.depth), ["575", "725"]);
  assert.deepEqual(derive(normalized).frames.map(frame => frame.depth), ["575", "725"]);

  const east = normalized.walls[0];
  const renamed = replacePhaseRow(normalized, "walls", east, { ...east, name: "2b" });
  assert.deepEqual(renamed.openings.map(row => row.wall), ["2b", "2a"]);
});
