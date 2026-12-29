import type { Catalog, Row } from "./types";

export const defaultFrameAnchors = ["STD", "SLV", "LAG", "BLT", "SLF", "Caps"];
export const anchorOptions = (catalogs: readonly Catalog[]) =>
  catalogs.filter((entry) => entry.category === "Anchors").map((entry) => entry.value);

const text = (value: Row[string]) => String(value ?? "").trim();
const normalized = (value: Row[string]) => text(value).toLowerCase();

function wallConstruction(wall: Row | undefined) {
  if (!wall) return "";
  if (wall.construction) return normalized(wall.construction);
  const evidence = [wall.name, wall.description, wall.layers].map(text).join(" ");
  const concrete = /\b(?:concrete|cmu)\b/i.test(evidence);
  const stud = /\bstuds?\b/i.test(evidence);
  if (concrete === stud) return "";
  return concrete ? "concrete" : "stud";
}

function quantityFromHeight(value: Row[string]) {
  const height = text(value).replace(/[’′]/g, "'").replace(/[”″]/g, '"');
  const feetAndInches = height.match(/^(\d+)\s*(?:[/\-]|'\s*-?)\s*(\d{1,2})\s*"?$/);
  const feet = height.match(/^(\d)\s*'?$/);
  const inches = height.match(/^(\d{2,3})\s*"?$/);
  const total = feetAndInches && Number(feetAndInches[2]) < 12
    ? 12 * Number(feetAndInches[1]) + Number(feetAndInches[2])
    : feet ? 12 * Number(feet[1]) : Number(inches?.[1]);
  if (total === 80 || total === 84) return 6;
  if (total === 96) return 8;
  return "";
}

export function frameAnchor(opening: Row, wall: Row | undefined, options: readonly string[]) {
  const type = normalized(opening.frameType);
  let suggested = "";
  if (type === "std") suggested = "std";
  if (type === "cpd") suggested = "caps";
  if (type === "pd") {
    const construction = wallConstruction(wall);
    if (construction === "concrete") suggested = "slv";
    if (construction === "stud") suggested = "lag";
  }
  const saved = text(opening.anchor);
  const anchor = saved || options.find((option) => normalized(option) === suggested) || "";
  const getsCaps = normalized(anchor) === "caps" || (!anchor && type === "cpd");
  const anchorQty = text(opening.anchorQty) !== "" ? opening.anchorQty
    : getsCaps ? "" : quantityFromHeight(opening.height);
  return { anchor, anchorQty };
}
