import { ProjectData, Row, stages } from "./types";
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
/** The Hardware tab includes drafts for review; production totals still use derive(). */
export function hardwareReviewRows(data: Pick<ProjectData, "hardware">, computedHardware: Row[]): Row[] {
  return [...computedHardware, ...data.hardware.filter((row) => row.reviewState === "ai-draft")];
}
/** Review counts include saved drafts even though production totals exclude them. */
export function phaseReviewCounts(data: ProjectData) {
  const kinds = ["openings", "walls", "doorTypes", "hardware"] as const;
  const drafts = Object.fromEntries(kinds.map(kind => [kind, data[kind].filter(row => !row.deleted && row.reviewState === "ai-draft").length])) as Record<typeof kinds[number], number>;
  return { openings: data.openings.filter(row => !row.deleted).length, drafts,
    totalDrafts: kinds.reduce((sum, kind) => sum + drafts[kind], 0) };
}
export function derive(data: ProjectData) {
  const openings = data.openings.filter(eligible);
  const key = (v: unknown) => str(v).toLowerCase();
  const openingKey = (row: Row) => key(row.sourceBuilding ? `${row.sourceBuilding}/${row.name}` : row.name);
  const walls = new Map(data.walls.filter((row) => row.reviewState !== "ai-draft").map((w) => [key(w.name), w]));
  const types = new Map(data.doorTypes.filter((row) => row.reviewState !== "ai-draft").map((t) => [key(t.name), t]));
  const groupCounts = new Map<string, number>(),
    nameCounts = new Map<string, number>(),
    groups = new Map<string, Row[]>();
  for (const o of openings) {
    groupCounts.set(key(o.group), (groupCounts.get(key(o.group)) || 0) + 1);
    nameCounts.set(openingKey(o), (nameCounts.get(openingKey(o)) || 0) + 1);
  }
  const reviewedHardware = data.hardware.filter((row) => row.reviewState !== "ai-draft");
  for (const h of reviewedHardware) {
    const g = key(h.group);
    groups.set(g, [...(groups.get(g) || []), h]);
  }
  const hardware = reviewedHardware.map(
    (
      h,
    ): Row & {
      frameCount: number;
      lineQty: number;
      selectedBrand: unknown;
      selectedComponent: unknown;
    } => {
      const count = groupCounts.get(key(h.group)) || 0;
      return {
        ...h,
        selectedBrand: h.veSelected ? h.veBrand : h.brand,
        selectedComponent: h.veSelected ? h.veComponent : h.component,
        frameCount: count,
        lineQty: count * Number(h.qty || 0),
      };
    },
  );
  const frames: Row[] = openings.map((o) => {
    const wall = walls.get(key(o.wall));
    const mods = (groups.get(key(o.group)) || [])
      .filter((h) => h.frameMod)
      .map((h) => str(h.frameMod))
      .join(", ");
    const depth = str(wall?.size);
    const dims =
      str(o.width).replaceAll("/", "") + str(o.height).replaceAll("/", "");
    const partName = `${dims} ${depth} ${str(o.handing)} ${mods ? mods.replaceAll(",", "") + " " : ""}${str(o.frameType)}`;
    return { ...o, depth, accessories: mods, partName };
  });
  const doors: Row[] = frames.filter(openingHasDoor).map((o) => {
    const t = types.get(key(o.doorType));
    const h = groups.get(key(o.group)) || [];
    const typ = h
      .filter((h) => h.doorMod)
      .map((h) => str(h.doorMod))
      .join(", ");
    const prep = h
      .filter((h) => h.doorPrep)
      .map((h) => str(h.doorPrep))
      .join(", ");
    const fire = o.sourceDocumentId ? str(o.fire) : str(t?.fire || o.fire);
    const material = str(o.doorMaterial || t?.material);
    const window = str(t?.window);
    const partName = [
      material,
      str(o.width).replaceAll("/", "") + str(o.height).replaceAll("/", ""),
      str(o.handing),
      typ,
      window,
      fire,
      prep,
    ].join(" ");
    return {
      ...o,
      brand: str(t?.brand),
      material,
      window,
      fire,
      pr: str(t?.pr),
      typ,
      prep,
      partName,
    };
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
    const size = str(frame.depth) || "Size not set";
    const frameType = str(frame.frameType);
    const name = str(frame.anchor) || (/\bkd\b|knockdown/i.test(frameType) ? "Short lag" : "Wood stud anchor");
    const heightFeet = Number.parseInt(str(frame.height).match(/^\s*(\d+)/)?.[1] || "7", 10);
    const quantity = Number(frame.anchorQty || (heightFeet >= 8 ? 8 : 6));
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
        !walls.has(key(o.wall)) && !same(o.wall, "NA")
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
        /TBD/i.test(str(walls.get(key(o.wall))?.size))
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
