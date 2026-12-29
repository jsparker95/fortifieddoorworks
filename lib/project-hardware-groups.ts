import type { Kind, PhaseContent, ProjectData, ProjectPhase, Row } from "./types";

const label = (value: Row[string]) => String(value ?? "").trim();
const groupKey = (value: Row[string]) => label(value).toLowerCase();

type Group = { id: string; scoped: boolean; assigned?: string };

function phaseGroups(phase: ProjectPhase, projectName: string, projectBuilding: string) {
  const rows = [...phase.data.hardware, ...phase.data.openings];
  const scopes = [...new Set([
    projectName, projectBuilding, phase.name,
    ...rows.flatMap(row => [label(row.sourceBuilding), label(row.hardwareGroupScope)]),
  ].map(label).filter(Boolean))].sort((a, b) => b.length - a.length);
  const groups = new Map<string, Group>();
  for (const row of rows) {
    const reference = label(row.group);
    const key = groupKey(reference);
    if (!key || groups.has(key)) continue;
    let id = reference;
    for (let scope = scopes.find(name => groupKey(id).startsWith(`${name.toLowerCase()} / `)); scope;
      scope = scopes.find(name => groupKey(id).startsWith(`${name.toLowerCase()} / `))) {
      id = id.slice(scope.length + 3).trim();
    }
    groups.set(key, { id, scoped: id !== reference });
  }
  return groups;
}

/**
 * Allocate once per group, then update every member and opening together.
 * Give established phases priority over the phase receiving edits or imports.
 */
export function withUniqueHardwareGroups(
  data: ProjectData,
  { projectName = "", projectBuilding = "", editedPhaseId }: {
    projectName?: string;
    projectBuilding?: string;
    editedPhaseId?: string;
  } = {},
): ProjectData {
  if (!data.phases?.length) return data;
  const plans = data.phases.map(phase => ({ phase, groups: phaseGroups(phase, projectName, projectBuilding) }));
  const reserved = new Set(plans.flatMap(({ groups }) => [...groups.values()].map(group => groupKey(group.id))));
  const used = new Set<string>();
  const byPriority = [...plans].sort((a, b) => Number(a.phase.id === editedPhaseId) - Number(b.phase.id === editedPhaseId));
  for (const { groups } of byPriority) {
    for (const group of [...groups.values()].sort((a, b) => Number(a.scoped) - Number(b.scoped))) {
      let assigned = group.id;
      if (used.has(groupKey(assigned))) {
        let suffix = 2;
        do {
          assigned = `${group.id}-${suffix++}`;
        } while (used.has(groupKey(assigned)) || reserved.has(groupKey(assigned)));
      }
      group.assigned = assigned;
      used.add(groupKey(assigned));
    }
  }
  let changed = false;
  const phases = plans.map(({ phase, groups }) => {
    const aliases = new Map(Object.entries(phase.data.hardwareGroupAliases ?? {}));
    const previous = new Map(aliases);
    for (const [source, target] of previous) {
      const assigned = groups.get(groupKey(target))?.assigned;
      if (assigned) aliases.set(source, assigned);
    }
    let phaseChanged = false;
    const assign = (row: Row): Row => {
      const reference = groupKey(row.group);
      const assigned = groups.get(reference)?.assigned;
      if (assigned === undefined || assigned === row.group) return row;
      if (reference !== groupKey(assigned) && !aliases.has(reference)) aliases.set(reference, assigned);
      phaseChanged = true;
      return {
        ...row, group: assigned,
        ...(row.sourceDocumentId && !row.sourceHardwareGroup ? { sourceHardwareGroup: row.group } : {}),
      };
    };
    const hardware = phase.data.hardware.map(assign);
    const openings = phase.data.openings.map(assign);
    if (!phaseChanged) return phase;
    changed = true;
    return { ...phase, data: {
      ...phase.data, hardware, openings,
      ...(aliases.size ? { hardwareGroupAliases: Object.fromEntries(aliases) } : {}),
    } };
  });
  if (!changed) return data;
  const active = phases.find(phase => phase.id === data.activePhaseId) ?? phases[0];
  return { ...data, ...active.data, phases };
}

/** Use saved IDs when the same drawing groups are imported again. */
export function applyHardwareGroupAliases(phase: PhaseContent, rows: Partial<Record<Kind, Row[]>>) {
  if (!phase.hardwareGroupAliases) return rows;
  const aliases = new Map(Object.entries(phase.hardwareGroupAliases));
  const result = { ...rows };
  for (const kind of ["openings", "hardware"] as const) {
    if (!rows[kind]) continue;
    result[kind] = rows[kind].map(row => {
      const assigned = aliases.get(groupKey(row.group));
      return assigned ? { ...row, group: assigned } : row;
    });
  }
  return result;
}
