import type { Catalog, Row } from "./types";

export const defaultFrameAnchors = ["STD", "SLV", "LAG", "BLT", "SLF", "Caps"];
export const anchorOptions = (catalogs: readonly Catalog[]) =>
  catalogs.filter((entry) => entry.category === "Anchors").map((entry) => entry.value);

const text = (value: Row[string]) => String(value ?? "").trim();

function quantityFromHeight(value: Row[string]) {
  const height = text(value).replace(/[’′]/g, "'").replace(/[”″]/g, '"')
    .replaceAll("½", " 1/2").replaceAll("¼", " 1/4").replaceAll("¾", " 3/4");
  const feetAndInches = height.match(/^(\d+)\s*(?:[/\-]|'\s*-?)\s*(\d{1,2})(?:\s+(\d+)\/(\d+))?\s*"?$/);
  const feet = height.match(/^(\d{1,2}(?:\.\d+)?)\s*'$/) ?? height.match(/^(\d)$/);
  const inches = height.match(/^(\d{2,3}(?:\.\d+)?)\s*"?$/);
  let total = feet ? 12 * Number(feet[1]) : Number(inches?.[1]);
  if (feetAndInches) {
    const fraction = feetAndInches[3] ? Number(feetAndInches[3]) / Number(feetAndInches[4]) : 0;
    const inchPart = Number(feetAndInches[2]) + fraction;
    if (inchPart < 12) total = 12 * Number(feetAndInches[1]) + inchPart;
  }
  return Number.isFinite(total) && total > 0 ? total <= 84 ? 6 : 8 : "";
}

export const standardAnchor = (catalogs: readonly Catalog[]) =>
  catalogs.find(entry => entry.category === "Anchors" && entry.is_standard)?.value ?? "";

export function frameAnchor(opening: Row, standard: string) {
  const anchor = text(opening.anchor) || standard;
  const anchorQty = text(opening.anchorQty) !== "" ? opening.anchorQty : quantityFromHeight(opening.height);
  return { anchor, anchorQty };
}
