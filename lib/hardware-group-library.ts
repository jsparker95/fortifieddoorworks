import { hardwareSetKey } from "./drawing-takeoff/references";
import { hardwareGroupLabel, hardwareGroupScopes, resolveHardwareGroupId } from "./hardware-group-id";
import type { Catalog, PhaseContent, Row } from "./types";

export type HardwareTemplateLine = {
  brand: string;
  component: string;
  qty: number | null;
  frameMod?: string;
  doorMod?: string;
  doorPrep?: string;
};

export type HardwareGroupTemplate = {
  id: string;
  name: string;
  family: string;
  finish: string;
  active: boolean;
  source_url: string;
  components: HardwareTemplateLine[];
};

export const hardwareTemplateFields = [
  ["brand", "Brand"], ["component", "Component"], ["qty", "Qty"],
  ["frameMod", "Frame modifications"], ["doorMod", "Door type"], ["doorPrep", "Door prep"],
] as const;

const prepField = { accessory: "frameMod", type: "doorMod", prep: "doorPrep" } as const;

export function hardwareTemplatePrepValue(
  field: keyof typeof prepField,
  line: HardwareTemplateLine,
  catalog?: Pick<Catalog, keyof typeof prepField>,
) {
  return catalog?.[field]?.trim() || line[prepField[field]]?.trim() || "";
}

export function hardwareTemplateHeading(group: HardwareGroupTemplate) {
  const separator = group.name.indexOf(" · ");
  if (separator > 0) {
    const category = group.name.slice(0, separator).trim();
    const name = group.name.slice(separator + 3).trim();
    if (category && name) return { name, category };
  }
  return { name: group.name, category: group.family.trim() || "Uncategorized" };
}

export function hardwareTemplateComponentLabel(line: HardwareTemplateLine) {
  return [line.brand.trim(), line.component.trim()].filter(Boolean).join(" · ");
}

const brandKey = (brand: string) => brand.trim().toLowerCase();

export function hardwareTemplateBrands(groups: HardwareGroupTemplate[]) {
  const brands = new Map<string, string>();
  for (const group of groups) {
    for (const line of group.components) {
      const label = line.brand.trim();
      const key = brandKey(label);
      if (key && !brands.has(key)) brands.set(key, label);
    }
  }
  return [...brands.values()].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
}

const searchTerms = (value: string) => value.toLowerCase().split(/[\s·]+/).filter(Boolean);

export function hardwareTemplateComponentMatches(line: HardwareTemplateLine, query: string) {
  const label = hardwareTemplateComponentLabel(line).toLowerCase();
  return searchTerms(query).every(term => label.includes(term));
}

export function filterHardwareTemplates(groups: HardwareGroupTemplate[], filters: {
  query: string; category: string; brand: string; component: string;
}) {
  const terms = searchTerms(filters.query);
  const brand = brandKey(filters.brand);
  const component = filters.component.trim();
  return groups.filter(group => {
    const { category } = hardwareTemplateHeading(group);
    if (filters.category && category !== filters.category) return false;
    if (brand && !group.components.some(line => brandKey(line.brand) === brand)) return false;
    if (component && !group.components.some(line => hardwareTemplateComponentMatches(line, component))) return false;
    if (!terms.length) return true;
    const searchable = [group.name, category, group.family, group.finish, ...group.components.map(hardwareTemplateComponentLabel)]
      .join(" ").toLowerCase();
    return terms.every(term => searchable.includes(term));
  });
}

export type HardwareScheduleEvidence = {
  hardwareGroups?: unknown[] | null;
  scheduleSearch?: { completed?: boolean; schedules?: { kind: string }[] } | null;
};

export function canSuggestHardwareGroups(extractionComplete: boolean, evidence?: HardwareScheduleEvidence | null) {
  return extractionComplete && evidence?.scheduleSearch?.completed === true
    && !evidence.hardwareGroups?.length
    && !evidence.scheduleSearch.schedules?.some(schedule => schedule.kind === "hardware");
}

const words = (value: unknown) => String(value ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const uses = [
  ["fire riser", "riser"], ["classroom"], ["storeroom", "storage"], ["office"], ["privacy", "restroom", "toilet"],
  ["passage"], ["panic"], ["electric strike"], ["deadbolt"], ["exterior"], ["push pull"],
];

export function suggestHardwareGroups(groups: HardwareGroupTemplate[], opening?: Row) {
  if (!opening) return [];
  const requirement = hardwareGroupLabel(opening.group, hardwareGroupScopes({ openings: [opening] }));
  const evidence = ` ${words([opening.room, requirement, opening.notes, opening.scheduleNotes].join(" "))} `;
  const tags = uses.filter(terms => terms.some(term => evidence.includes(` ${term} `)));
  if (!tags.length) return [];
  return groups.filter(group => group.active).map(group => {
    const name = ` ${words(group.name)} `;
    const score = tags.reduce((sum, terms) => sum + (terms.some(term => name.includes(` ${term} `)) ? 1 : 0), 0);
    return { group, score };
  }).filter(entry => entry.score > 0).sort((a, b) => b.score - a.score).map(entry => entry.group);
}

export function validTemplateLines(components: HardwareTemplateLine[], requireQuantity = false) {
  return components.length > 0 && components.length <= 100 && components.every(line =>
    Boolean(line.component.trim()) &&
    (line.qty === null ? !requireQuantity : Number.isFinite(line.qty) && line.qty > 0));
}

export function addHardwareGroup(phase: PhaseContent, template: HardwareGroupTemplate, groupId: string, openingId?: string) {
  if (!hardwareSetKey(groupId)) throw new Error("Enter a hardware group ID.");
  if (!template.active || !validTemplateLines(template.components, true)) {
    throw new Error("This group needs valid components and quantities in Settings before it can be used.");
  }
  const opening = openingId ? phase.openings.find(row => row.id === openingId && !row.deleted) : undefined;
  if (openingId && !opening) throw new Error("The selected opening is no longer available.");
  const group = resolveHardwareGroupId(groupId, phase.hardware.map(row => String(row.group ?? "")), hardwareGroupScopes(phase), String(opening?.group ?? ""));
  const key = hardwareSetKey(group);
  const existing = phase.hardware.filter(row => hardwareSetKey(String(row.group ?? "")) === key);
  const matchesTemplate = existing.length === template.components.length && existing.every((row, index) =>
    row.sourceHardwareTemplateId === template.id &&
    hardwareTemplateFields.every(([field]) => String(row[field] ?? "") === String(template.components[index][field] ?? "")));
  if (existing.length && !matchesTemplate) throw new Error("This group ID already has other hardware. Enter a different group ID.");
  const canonicalGroup = String(existing[0]?.group ?? group);
  const added = existing.length ? [] : template.components.map(line => ({
    ...line, qty: line.qty ?? "", id: crypto.randomUUID(), group: canonicalGroup,
    sourceHardwareTemplateId: template.id, reviewState: "human-reviewed",
  }));
  if (!added.length && (!opening || opening.group === canonicalGroup)) return phase;
  return {
    ...phase,
    hardware: [...phase.hardware, ...added],
    openings: opening ? phase.openings.map(row => row.id === opening.id ? { ...row, group: canonicalGroup } : row) : phase.openings,
  };
}

export function groupHardwareRows(rows: Row[], sort: { key: string; direction: "asc" | "desc" }, scopes = hardwareGroupScopes({ hardware: rows })) {
  const groups = new Map<string, Row[]>();
  for (const row of rows) {
    const key = String(row.group ?? "").trim().toLowerCase();
    const members = groups.get(key);
    if (members) members.push(row);
    else groups.set(key, [row]);
  }
  const compare = (a: Row[string], b: Row[string]) =>
    String(a ?? "").localeCompare(String(b ?? ""), undefined, { numeric: true, sensitivity: "base" });
  const direction = sort.direction === "asc" ? 1 : -1;
  return [...groups.entries()].sort(([a], [b]) =>
    (compare(hardwareGroupLabel(a, scopes), hardwareGroupLabel(b, scopes)) || compare(a, b)) * (sort.key === "group" ? direction : 1))
    .flatMap(([groupKey, rows], index) => {
      if (sort.key !== "group") rows.sort((a, b) => compare(a[sort.key], b[sort.key]) * direction);
      return rows.map((row, rowIndex) => ({ row, groupKey, band: index % 2, startsGroup: rowIndex === 0 }));
    });
}
