import type { Row } from "./types";

/** Older extraction results prefixed the printed label with the source building. */
export function wallTypeLabel(value: string, building: unknown) {
  const prefix = typeof building === "string" && building.trim() ? building.trim() + " / " : "";
  return prefix && value.toLowerCase().startsWith(prefix.toLowerCase())
    ? value.slice(prefix.length).trim()
    : value;
}

export function wallTypeForOpening(walls: readonly Row[], opening: Row): Row | undefined {
  const key = (value: unknown) => String(value ?? "").trim().replace(/\s+/g, " ").toLowerCase();
  const reference = key(opening.wall);
  if (!reference) return undefined;
  const building = key(opening.sourceBuilding);
  const matches = walls.filter(wall => {
    const label = String(wall.name ?? "");
    return reference === key(label) || reference === key(wallTypeLabel(label, wall.sourceBuilding))
      || Boolean(wall.sourceBuilding && reference === key(wall.sourceBuilding + " / " + label));
  });
  const explicitScope = matches.find(wall => wall.sourceBuilding
    && reference === key(wall.sourceBuilding + " / " + wallTypeLabel(String(wall.name ?? ""), wall.sourceBuilding)));
  if (explicitScope) return explicitScope;
  const scoped = matches.find(wall => key(wall.sourceBuilding) === building);
  if (scoped) return scoped;
  const unscoped = matches.find(wall => !wall.sourceBuilding);
  if (unscoped) return unscoped;
  if (!building && new Set(matches.map(wall => key(wall.sourceBuilding))).size === 1) return matches[0];
  return undefined;
}
