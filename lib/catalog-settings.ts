import { standardHardwareGroupCategories } from "./settings-sections";
import type { Catalog } from "./types";
import { catalogBrandCategory, cutsheetMatchCategory, hasCatalogDocuments } from "./cutsheets";

export const hardwareComponentFields = [
  ["accessory", "Frame Ad"],
  ["type", "Door Type"],
  ["prep", "Door Prep"],
] as const;

export type CatalogField = "value" | "description" | (typeof hardwareComponentFields)[number][0];
export type CatalogSort = "value" | "newest" | "oldest";

const hardwareComponentColumns = [
  "Brand", "Value", "Description", "Document",
  ...hardwareComponentFields.map(([, label]) => label),
  "Created",
] as const;
export type HardwareComponentColumn = typeof hardwareComponentColumns[number];
export type HardwareComponentFilters = Partial<Record<HardwareComponentColumn, string>>;
export type HardwareComponentSort = { column: HardwareComponentColumn; direction: "ascending" | "descending" };
type CatalogColumn = HardwareComponentColumn | "Automatic match" | "Actions" | "Standard";

export function catalogColumns(category: string): CatalogColumn[] {
  if (category === standardHardwareGroupCategories) return ["Value", "Actions"];
  if (category === "Hardware components") {
    return [...hardwareComponentColumns, "Actions"];
  }

  const columns: CatalogColumn[] = ["Value", "Created"];
  if (catalogBrandCategory(category)) columns.push("Brand");
  if (cutsheetMatchCategory(category)) columns.push("Automatic match");
  columns.push("Description");
  if (category === "Anchors") columns.push("Standard");
  if (hasCatalogDocuments(category)) columns.push("Document");
  columns.push("Actions");
  return columns;
}

function createdTime(row: Catalog): number | null {
  const time = row.created_at ? Date.parse(row.created_at) : NaN;
  return Number.isFinite(time) ? time : null;
}

function compareCreated(a: Catalog, b: Catalog, direction: number): number {
  const first = createdTime(a), second = createdTime(b);
  // Keep unknown historical dates at the end in either direction.
  if (first === null) return second === null ? 0 : 1;
  if (second === null) return -1;
  return direction * (first - second);
}

function compareCatalogValues(a: Catalog, b: Catalog): number {
  return a.value.localeCompare(b.value) || a.id.localeCompare(b.id);
}

export function sortCatalogs(rows: Catalog[], sort: CatalogSort): Catalog[] {
  return [...rows].sort((a, b) => (sort === "value" ? 0 : compareCreated(a, b, sort === "oldest" ? 1 : -1)) || compareCatalogValues(a, b));
}

export function catalogCreatedDate(row: Catalog): string {
  const time = createdTime(row);
  return time === null ? "Unknown" : new Date(time).toLocaleDateString("en-US", {
    month: "short", day: "numeric", year: "numeric", timeZone: "America/Chicago",
  });
}

export function catalogFieldValue(field: CatalogField, value: string) {
  if (field === "value") {
    const trimmed = value.trim();
    if (!trimmed) throw new Error("Value cannot be empty.");
    return trimmed;
  }
  return field === "description" ? value : value.trim();
}

export function applyCatalogField(rows: Catalog[], id: string, field: CatalogField, value: string): Catalog[] {
  return rows.map((row) => row.id === id ? { ...row, [field]: value } : row);
}

export function filterCatalogs(rows: Catalog[], category: string, query: string): Catalog[] {
  const term = query.trim().toLocaleLowerCase();
  return rows.filter((row) => row.category === category &&
    (!term || row.value.toLocaleLowerCase().includes(term) || (row.description || "").toLocaleLowerCase().includes(term)));
}

export function filterAndSortHardwareComponents(rows: Catalog[], brands: Catalog[], filters: HardwareComponentFilters, sort: HardwareComponentSort): Catalog[] {
  const brandNames = new Map(brands.map((brand) => [brand.id, brand.value]));
  const activeFilters = hardwareComponentColumns.flatMap((column) => {
    const term = filters[column]?.trim().toLocaleLowerCase();
    return term ? [{ column, term }] : [];
  });
  const texts = {
    Brand: (row: Catalog) => brandNames.get(row.brand_id ?? "") ?? "",
    Value: (row: Catalog) => row.value,
    Document: (row: Catalog) => row.document_path ? row.document_name || "View document" : "",
    Description: (row: Catalog) => row.description ?? "",
    "Frame Ad": (row: Catalog) => row.accessory ?? "",
    "Door Type": (row: Catalog) => row.type ?? "",
    "Door Prep": (row: Catalog) => row.prep ?? "",
    Created: catalogCreatedDate,
  };
  const emptyLabels: HardwareComponentFilters = { Brand: "Brand required", Document: "No document", Description: "—" };
  const direction = sort.direction === "ascending" ? 1 : -1;
  const visible = rows.filter((row) => activeFilters.every(({ column, term }) =>
    (texts[column](row) || emptyLabels[column] || "").toLocaleLowerCase().includes(term)));
  return visible.sort((a, b) => {
    if (sort.column === "Created") return compareCreated(a, b, direction) || compareCatalogValues(a, b);
    const first = texts[sort.column](a), second = texts[sort.column](b);
    if (Boolean(first) !== Boolean(second)) return first ? -1 : 1;
    return direction * first.localeCompare(second) || compareCatalogValues(a, b);
  });
}

export function hardwareBrandId(rows: Catalog[], value: string): string {
  return catalogBrandId(rows, "Hardware components", value);
}

export function catalogBrandId(rows: Catalog[], category: string, value: string): string {
  const brands = catalogBrandCategory(category);
  const brand = rows.find((row) => row.category === brands && row.value === value.trim());
  if (!brand) throw new Error(`Choose a brand from ${brands} in Settings.`);
  return brand.id;
}

export function doorMaterialsForBrand(rows: Catalog[], brand: string) {
  const brandId = rows.find((row) => row.category === "Door brands" && row.value === brand)?.id;
  return rows.filter((row) => row.category === "Door materials" &&
    (!row.brand_id || row.brand_id === brandId)).map((row) => row.value);
}
