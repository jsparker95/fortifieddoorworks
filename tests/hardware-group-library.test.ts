import assert from "node:assert/strict";
import { test } from "node:test";
import { addHardwareGroup, appendHardwareTemplateComponents, canSuggestHardwareGroups, filterHardwareTemplates, groupHardwareRows, hardwareTemplateBrands, hardwareTemplateCatalog, hardwareTemplateHeading, hardwareTemplatePrepValue, selectHardwareTemplateComponent, suggestHardwareGroups, type HardwareGroupTemplate } from "../lib/hardware-group-library";
import { hardwareGroupChoices, hardwareGroupLabel, hardwareGroupScopes, resolveHardwareGroupId, scopedHardwareGroup, splitHardwareGroup } from "../lib/hardware-group-id";
import { emptyPhaseContent } from "../lib/types";

const example: HardwareGroupTemplate = {
  id: "preset-a", name: "Exterior · Storeroom / Fire Riser", family: "STD Levers", finish: "Satin Chrome",
  source_url: "", active: true,
  components: [{ brand: "Example", component: "Hinge", qty: 3 }, { brand: "Example", component: "Lever", qty: 1, doorMod: "C" }],
};

test("group prep fills each blank catalog field independently", () => {
  const line = { ...example.components[0], frameMod: "PC", doorMod: "C", doorPrep: "FB" };
  const catalog = { accessory: "MR", type: "  ", prep: "" };
  assert.equal(hardwareTemplatePrepValue("accessory", line, catalog), "MR");
  assert.equal(hardwareTemplatePrepValue("type", line, catalog), "C");
  assert.equal(hardwareTemplatePrepValue("prep", line, catalog), "FB");
  assert.equal(hardwareTemplatePrepValue("accessory", line), "PC");
  assert.equal(hardwareTemplatePrepValue("prep", example.components[0]), "");
});

test("component lookup resolves older group rows by part and brand, then follows a saved catalog ID", () => {
  const catalog = hardwareTemplateCatalog([
    { id: "brand-a", category: "Hardware brands", value: "Example", description: "" },
    { id: "brand-b", category: "Hardware brands", value: "Other", description: "" },
    { id: "part-a", category: "Hardware components", brand_id: "brand-a", value: "Lever", description: "" },
    { id: "part-b", category: "Hardware components", brand_id: "brand-b", value: "Lever", description: "", accessory: "PC" },
  ]);
  const oldLine = { ...example.components[1], component: " LEVER " };
  const original = catalog.find(oldLine)!;
  const replacement = catalog.find({ ...oldLine, componentId: "part-b" })!;
  assert.equal(original.row.id, "part-a");
  assert.equal(catalog.find({ ...oldLine, brand: "" }), undefined);
  assert.equal(catalog.find({ ...oldLine, componentId: "archived" }), undefined);
  assert.equal(selectHardwareTemplateComponent(oldLine, original, original).doorMod, "C");
  const updated = selectHardwareTemplateComponent(oldLine, replacement, original);
  assert.equal(updated.brand, "Other");
  assert.equal(updated.componentId, "part-b");
  assert.equal(updated.qty, oldLine.qty);
  assert.equal(updated.frameMod, "PC");
  assert.equal(updated.doorMod, undefined);
});

test("adding several catalog parts keeps existing quantities and skips duplicate and unavailable parts", () => {
  const catalog = hardwareTemplateCatalog([
    { id: "brand", category: "Hardware brands", value: "Example", description: "" },
    { id: "hinge", category: "Hardware components", brand_id: "brand", value: "Hinge", description: "" },
    { id: "closer", category: "Hardware components", brand_id: "brand", value: "Closer", description: "", accessory: "PC" },
    { id: "stop", category: "Hardware components", brand_id: "brand", value: "Stop", description: "" },
  ]);
  const existing = example.components.slice(0, 1);
  const updated = appendHardwareTemplateComponents(existing, ["hinge", "stop", "missing", "closer", "stop"], catalog);
  assert.deepEqual(updated.map(({ component, qty, frameMod }) => [component, qty, frameMod]),
    [["Hinge", 3, undefined], ["Closer", 1, "PC"], ["Stop", 1, undefined]]);
  assert.deepEqual(updated.slice(1).map(line => line.componentId), ["closer", "stop"]);
  assert.equal(appendHardwareTemplateComponents(Array(99).fill(existing[0]), ["closer", "stop"], catalog).length, 100);
});

test("hardware groups show the workbook category and keep custom names and family fallbacks", () => {
  assert.deepEqual(hardwareTemplateHeading(example), { name: "Storeroom / Fire Riser", category: "Exterior" });
  assert.deepEqual(hardwareTemplateHeading({ ...example, name: "Office", family: "Custom" }), { name: "Office", category: "Custom" });
  assert.deepEqual(hardwareTemplateHeading({ ...example, name: "Office", family: " " }), { name: "Office", category: "Uncategorized" });
});

test("hardware group search and filters intersect, matching component terms on a single line", () => {
  const office = { ...example, id: "office", name: "Lever Only · Office", active: false,
    components: [{ brand: "McKinney", component: "Hinge", qty: 3 }, { brand: "Schlage", component: "ND01 Passage Lever", qty: 1 }] };
  const groups = [example, office];
  const emptyFilters = { query: "", category: "", brand: "", component: "" };
  assert.deepEqual(filterHardwareTemplates(groups, emptyFilters), groups);
  assert.deepEqual(filterHardwareTemplates(groups, { ...emptyFilters, query: "CHROME office", category: "Lever Only", component: "Schlage · ND01 Passage Lever" }), [office]);
  assert.deepEqual(filterHardwareTemplates(groups, { ...emptyFilters, query: "ND01", category: "Exterior" }), []);
  assert.deepEqual(filterHardwareTemplates(groups, { ...emptyFilters, component: "McKinney ND01" }), []);
  assert.deepEqual(filterHardwareTemplates(groups, { ...emptyFilters, component: "hinge" }), groups);
  assert.deepEqual(filterHardwareTemplates(groups, { ...emptyFilters, brand: "  schlage " }), [office]);
  assert.deepEqual(filterHardwareTemplates(groups, { ...emptyFilters, brand: "schlag" }), []);
  assert.deepEqual(filterHardwareTemplates(groups, { ...emptyFilters, brand: "Schlage", category: "Exterior" }), []);
  assert.deepEqual(filterHardwareTemplates(groups, { ...emptyFilters, brand: "McKinney", component: "ND01" }), [office]);
  assert.deepEqual(hardwareTemplateBrands([...groups, {
    ...office, components: [{ brand: "  SCHLAGE ", component: "Lever", qty: 1 }, { brand: "", component: "Hinge", qty: 3 }],
  }]), ["Example", "McKinney", "Schlage"]);
});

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

test("short IDs preserve the source references for distinct buildings", () => {
  const phase = emptyPhaseContent();
  phase.openings = [{ id: "opening", sourceBuilding: "HARMONS SPANISH FORK", group: "HARMONS SPANISH FORK / 2" }];
  const scopes = hardwareGroupScopes(phase, "Second building", "Phase 1");
  const first = "HARMONS SPANISH FORK / 2";
  const second = "Second building / 2";
  assert.equal(hardwareGroupLabel(first, scopes), "2");
  assert.equal(hardwareGroupLabel("Phase 1 / H-1", scopes), "H-1");
  assert.equal(hardwareGroupLabel(example.name, scopes), example.name);
  assert.deepEqual(hardwareGroupChoices([first, second], scopes).map(({ value, id, section }) => [value, id, section]), [
    [first, "2", "HARMONS SPANISH FORK"], [second, "2", "Second building"],
  ]);
  assert.equal(resolveHardwareGroupId("2", [first], scopes), first);
  assert.equal(resolveHardwareGroupId("2", [first, second], scopes, second), second);
  assert.throws(() => resolveHardwareGroupId("2", [first, second], scopes), /multiple buildings/);
  const { id, scope } = splitHardwareGroup(first, scopes);
  assert.equal(scopedHardwareGroup(id, scope), first);

  const updated = addHardwareGroup(phase, example, "2", "opening");
  assert.equal(updated.openings[0].group, first);
  assert.ok(updated.hardware.every(row => row.group === first));
});
