import type { Catalog } from "../types";
import type { workerClient } from "./job-store";

type Database = ReturnType<typeof workerClient>;
const key = (value: string) => value.trim().toLowerCase();
const modelKey = (value: string) => key(value).replace(/[^a-z0-9]/g, "");

export async function readTradeCatalog(db: Database, categories: string[]) {
  const rows: Catalog[] = [];
  for (let start = 0; ; start += 500) {
    const { data, error } = await db.from("catalogs").select("*").in("category", categories).order("id").range(start, start + 499);
    if (error) throw error;
    rows.push(...data as Catalog[]);
    if (data.length < 500) return rows;
  }
}

type HardwareLine = { component: string; brand: string; name: string; sourceRequirement?: boolean };

export function findHardwareComponent(line: HardwareLine, components: Catalog[], brandId?: string) {
  const model = modelKey(line.component);
  if (!model) return undefined;
  const matches = components.filter(row => {
    const part = key(row.value);
    const full = key(line.component);
    return modelKey(part) === model || key(row.description) === full ||
      (part.length >= 4 && /[0-9]/.test(part) && full.startsWith(part) && /^[\s,;(]/.test(full.slice(part.length)));
  });
  const compatible = matches.filter(row => !brandId || row.brand_id === brandId || !row.brand_id);
  const exact = compatible.filter(row => key(row.value) === key(line.component));
  return (exact.length === 1 ? exact[0] : undefined) || (compatible.length === 1 ? compatible[0] : undefined);
}

export async function resolveHardwareCatalog<T extends HardwareLine>(db: Database, lines: T[], createMissing: boolean) {
  const catalogs = await readTradeCatalog(db, ["Hardware components", "Hardware brands"]);
  const components = catalogs.filter(row => row.category === "Hardware components");
  const brands = catalogs.filter(row => row.category === "Hardware brands");
  const unknown = brands.find(row => key(row.value) === "unknown");
  const lineKey = (line: HardwareLine) => JSON.stringify([key(line.brand), key(line.component)]);
  const resolve = new Map<string, Catalog>();
  const inserts: Array<{ category: string; value: string; description: string; brand_id: string; ai_generated: boolean }> = [];
  for (const line of lines) {
    const value = line.component.trim();
    if (!value || line.sourceRequirement || /^(?:by others|by owner|n\/?a|not specified|none)$/i.test(value)) continue;
    const brand = brands.find(row => key(row.value) === key(line.brand));
    const existing = findHardwareComponent(line, components, brand?.id);
    if (existing) resolve.set(lineKey(line), existing);
    else if (createMissing && (brand || unknown) && !inserts.some(row => key(row.value) === key(value))) {
      const description = [line.name !== value ? line.name : "", !brand ? line.brand : ""].filter(Boolean).join(" · ");
      inserts.push({ category: "Hardware components", value, description, brand_id: (brand || unknown)!.id, ai_generated: true });
    }
  }
  if (inserts.length) {
    const { error } = await db.from("catalogs").upsert(inserts, { onConflict: "category,value", ignoreDuplicates: true });
    if (error) throw error;
    const current = await readTradeCatalog(db, ["Hardware components"]);
    for (const line of lines) {
      const existing = findHardwareComponent(line, current, brands.find(row => key(row.value) === key(line.brand))?.id);
      if (existing) resolve.set(lineKey(line), existing);
    }
  }
  return lines.map(line => ({ ...line, catalogComponent: line.sourceRequirement ? "" : resolve.get(lineKey(line))?.value || "" }));
}
