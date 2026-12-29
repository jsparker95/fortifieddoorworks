import { wallTypeForOpening } from "./wall-types";
import { frameAnchor, standardAnchor } from "./frame-anchors";
import { Catalog, ProjectData, Row, stages } from "./types";
export const str = (v: unknown) =>
  v === undefined || v === null ? "" : String(v);
export const same = (a: unknown, b: unknown) =>
  str(a).toLowerCase() === str(b).toLowerCase();
export const openingHasDoor = (row: Row) => {
  const type = str(row.doorType).trim();
  if (/^(?:n\/?a|none|no door)$/i.test(type) || (str(row.leafCount) !== "" && Number(row.leafCount) === 0)) return false;
  return Boolean(type) || !/^(?:co|cased open(?:ing)?|window(?: frame)?|borrowed lite)$/i.test(str(row.frameType).trim());
};
export const eligible = (r: Row) => !r.deleted && r.reviewState !== "ai-draft" && !!str(r.name).trim();
/** Review counts include saved drafts even though production totals exclude them. */
export function phaseReviewCounts(data: ProjectData) {
  const kinds = ["openings", "walls", "doorTypes", "hardware"] as const;
  const drafts = Object.fromEntries(kinds.map(kind => [kind, data[kind].filter(row => !row.deleted && row.reviewState === "ai-draft").length])) as Record<typeof kinds[number], number>;
  return { openings: data.openings.filter(row => !row.deleted).length, drafts,
    totalDrafts: kinds.reduce((sum, kind) => sum + drafts[kind], 0) };
}
const key = (value: unknown) => str(value).toLowerCase();

function definitions(rows: Row[]) {
  const byName = new Map<string, Row>();
  for (const row of rows) {
    const name = key(row.name);
    if (!byName.has(name)) byName.set(name, row);
  }
  return byName;
}

function hardwareGroups(rows: Row[]) {
  const groups = new Map<string, Row[]>();
  for (const row of rows) {
    const group = key(row.group);
    const members = groups.get(group);
    if (members) members.push(row);
    else groups.set(group, [row]);
  }
  return groups;
}

function selectedHardware(row: Row) {
  return {
    selectedBrand: row.veSelected ? row.veBrand : row.brand,
    selectedComponent: row.componentSelection || (row.veSelected ? row.veComponent : row.component),
  };
}

function hardwareWithQuantities(
  row: Row,
  groupCounts: ReadonlyMap<string, number>,
): Row & ReturnType<typeof selectedHardware> & { frameCount: number; lineQty: number } {
  const frameCount = groupCounts.get(key(row.group)) || 0;
  return { ...row, ...selectedHardware(row), frameCount, lineQty: frameCount * Number(row.qty || 0) };
}

/** Count matching Frames tab rows for review, including frames still in draft. */
export function hardwareReviewRows(data: Pick<ProjectData, "hardware" | "openings">): Row[] {
  const groupCounts = new Map<string, number>();
  for (const frame of data.openings) {
    if (frame.deleted) continue;
    const group = key(frame.group);
    groupCounts.set(group, (groupCounts.get(group) || 0) + 1);
  }
  const reviewed: Row[] = [];
  const drafts: Row[] = [];
  for (const row of data.hardware) {
    const rows = row.reviewState === "ai-draft" ? drafts : reviewed;
    rows.push(hardwareWithQuantities(row, groupCounts));
  }
  return [...reviewed, ...drafts];
}

function hardwareValues(rows: Row[], field: "frameMod" | "doorMod" | "doorPrep") {
  return rows.filter((row) => row[field]).map((row) => str(row[field])).join(", ");
}

function hardwareComponentMap(catalogs: readonly Catalog[]) {
  return new Map(catalogs.filter(row => row.category === "Hardware components").map(row => [key(row.value), row]));
}

function dimensions(opening: Row) {
  return str(opening.width).replaceAll("/", "") + str(opening.height).replaceAll("/", "");
}

function frameRow(opening: Row, wall: Row | undefined, hardware: Row[], standard: string, components: ReadonlyMap<string, Catalog>): Row {
  const depth = str(wall?.size);
  const accessories = hardware.map(row => components.get(key(selectedHardware(row).selectedComponent))?.accessory ?? (components.size ? "" : str(row.frameMod)))
    .map(value => value.trim()).filter(Boolean).join(" ");
  const mods = accessories ? accessories + " " : "";
  const partName = `${dimensions(opening)} ${depth} ${str(opening.handing)} ${mods}${str(opening.frameType)}`;
  return { ...opening, ...frameAnchor(opening, standard), depth, accessories, partName };
}

function doorRow(opening: Row, type: Row | undefined, hardware: Row[], material: string, fire: string): Row {
  const typ = hardwareValues(hardware, "doorMod");
  const prep = hardwareValues(hardware, "doorPrep");
  const window = str(type?.window);
  const partName = [material, dimensions(opening), str(opening.handing), typ, window, fire, prep].join(" ");
  return { ...opening, brand: str(type?.brand), material, window, fire, pr: str(type?.pr), typ, prep, partName };
}

/** Schedule views mirror the editable phase records, including draft and excluded openings. */
export function phaseScheduleRows(data: ProjectData, catalogs: readonly Catalog[] = []) {
  const standard = standardAnchor(catalogs);
  const components = hardwareComponentMap(catalogs);
  const types = definitions(data.doorTypes);
  const groups = hardwareGroups(data.hardware);
  const frames: Row[] = [];
  const doors: Row[] = [];
  for (const opening of data.openings) {
    const hardware = groups.get(key(opening.group)) || [];
    const type = types.get(key(opening.doorType));
    frames.push(frameRow({ ...opening, fire: opening.fire || type?.fire || "" }, wallTypeForOpening(data.walls, opening), hardware, standard, components));
    doors.push(doorRow(opening, type, hardware, str(type?.material), str(type?.fire || opening.fire)));
  }
  return { frames, doors };
}

export function derive(data: ProjectData, catalogs: readonly Catalog[] = []) {
  const standard = standardAnchor(catalogs);
  const components = hardwareComponentMap(catalogs);
  const openings = data.openings.filter(eligible);
  const openingKey = (row: Row) => key(row.sourceBuilding ? `${row.sourceBuilding}/${row.name}` : row.name);
  const reviewed = (row: Row) => row.reviewState !== "ai-draft";
  const walls = data.walls.filter(reviewed).reverse();
  const types = new Map(data.doorTypes.filter(reviewed).map((t) => [key(t.name), t]));
  const groupCounts = new Map<string, number>();
  const nameCounts = new Map<string, number>();
  for (const o of openings) {
    groupCounts.set(key(o.group), (groupCounts.get(key(o.group)) || 0) + 1);
    nameCounts.set(openingKey(o), (nameCounts.get(openingKey(o)) || 0) + 1);
  }
  const reviewedHardware = data.hardware.filter(reviewed);
  const groups = hardwareGroups(reviewedHardware);
  const hardware = reviewedHardware.map((row) => hardwareWithQuantities(row, groupCounts));
  const frames = openings.map((opening) =>
    frameRow({ ...opening, fire: opening.fire || types.get(key(opening.doorType))?.fire || "" }, wallTypeForOpening(walls, opening), groups.get(key(opening.group)) || [], standard, components),
  );
  const doors = frames.filter(openingHasDoor).map((opening) => {
    const type = types.get(key(opening.doorType));
    const fire = opening.sourceDocumentId ? str(opening.fire || type?.fire) : str(type?.fire || opening.fire);
    return doorRow(opening, type, groups.get(key(opening.group)) || [], str(opening.doorMaterial || type?.material), fire);
  });
  function group(items: Row[]) {
    const grouped = new Map<
      string,
      { name: string; count: number; openings: string[] }
    >();
    items.forEach((o) => {
      const name = str(o.partName);
      const v = grouped.get(name) || { name, count: 0, openings: [] };
      v.count++;
      v.openings.push(str(o.name));
      grouped.set(name, v);
    });
    return [...grouped.values()];
  }
  const hardwareTakeoff = new Map<
    string,
    { brand: string; name: string; count: number }
  >();
  hardware
    .filter((h) => h.frameCount > 0)
    .forEach((h) => {
      const brand = str(h.selectedBrand),
        name = str(h.selectedComponent),
        key = JSON.stringify([brand, name]);
      const v = hardwareTakeoff.get(key) || { brand, name, count: 0 };
      v.count += h.lineQty;
      hardwareTakeoff.set(key, v);
    });
  const frameTakeoff = group(frames.filter((o) => !same(o.wall, "NA")));
  const frameSortKey = (name: string) => {
    const parts = name.trim().split(/\s+/);
    const dimensions = parts[0] || "";
    const width = Number(dimensions.slice(0, 2)) || 0;
    const height = Number(dimensions.slice(2)) || 0;
    const jamb = Number(parts[1]) || 0;
    const hand = key(parts[2]);
    const handOrder = hand.startsWith("non") || hand === "n" ? 0 : hand === "l" || hand.startsWith("left") ? 1 : hand === "r" || hand.startsWith("right") ? 2 : 3;
    return { jamb, width, height, hand: handOrder };
  };
  frameTakeoff.sort((a, b) => {
    const ka = frameSortKey(a.name), kb = frameSortKey(b.name);
    return ka.jamb - kb.jamb || ka.width - kb.width || ka.height - kb.height || ka.hand - kb.hand || a.name.localeCompare(b.name);
  });
  const doorTakeoff = group(doors.filter((o) => !same(o.doorType, "NA")));
  const anchors = new Map<string, { name: string; size: string; count: number }>();
  for (const frame of frames) {
    const name = str(frame.anchor);
    const quantity = Number(frame.anchorQty);
    if (!name || !Number.isFinite(quantity) || quantity <= 0) continue;
    const size = /^std$/i.test(name) ? str(frame.depth) || "Size not set" : "";
    const key = JSON.stringify([name.toLowerCase(), size.toLowerCase()]);
    const item = anchors.get(key) || { name, size, count: 0 };
    item.count += quantity;
    anchors.set(key, item);
  }
  const done = openings.reduce(
    (n, o) => n + stages.filter((s) => data.milestones[o.id]?.[s]).length,
    0,
  );
  const progress = openings.length
    ? Math.round((done / (openings.length * stages.length)) * 100)
    : 0;
  const warnings = openings.flatMap(
    (o) =>
      [
        !wallTypeForOpening(walls, o) && !same(o.wall, "NA")
          ? `${o.name}: wall type is missing`
          : null,
        !types.has(key(o.doorType)) && !same(o.doorType, "NA")
          ? `${o.name}: door type is missing`
          : null,
        !groups.has(key(o.group))
          ? `${o.name}: hardware group is missing`
          : null,
        (nameCounts.get(openingKey(o)) || 0) > 1
          ? `${o.name}: duplicate opening mark`
          : null,
        /TBD/i.test(str(wallTypeForOpening(walls, o)?.size))
          ? `${o.name}: wall size needs confirmation`
          : null,
      ].filter(Boolean) as string[],
  );
  return {
    frames,
    doors,
    hardware,
    frameTakeoff,
    doorTakeoff,
    anchorTakeoff: [...anchors.values()].sort((a, b) => a.size.localeCompare(b.size) || a.name.localeCompare(b.name)),
    hardwareTakeoff: [...hardwareTakeoff.values()],
    progress,
    warnings,
  };
}
