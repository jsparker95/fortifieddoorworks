import type { PhaseContent } from "./types";

export function hardwareGroupScopes(data?: Partial<Pick<PhaseContent, "openings" | "hardware">>, ...names: string[]) {
  for (const row of [...(data?.openings ?? []), ...(data?.hardware ?? [])]) {
    names.push(String(row.sourceBuilding ?? ""), String(row.hardwareGroupScope ?? ""));
  }
  return [...new Set(names.map(name => name.trim()).filter(Boolean))].sort((a, b) => b.length - a.length);
}

export function splitHardwareGroup(value: unknown, scopes: readonly string[]) {
  const text = String(value ?? "").trim();
  const lower = text.toLowerCase();
  const scope = scopes.find(name => lower.startsWith(`${name.toLowerCase()} / `));
  return scope ? { scope: text.slice(0, scope.length), id: text.slice(scope.length + 3).trim() } : { scope: "", id: text };
}

export function hardwareGroupLabel(value: unknown, scopes: readonly string[]) {
  return splitHardwareGroup(value, scopes).id;
}

export function scopedHardwareGroup(id: string, scope: string) {
  return id && scope ? `${scope} / ${id}` : id;
}

/** Map an edited or pasted ID back to its stored reference when the scope is clear. */
export function resolveHardwareGroupId(input: string, values: readonly string[], scopes: readonly string[], current = "") {
  const value = input.trim();
  if (!value) return value;
  const { scope, id } = splitHardwareGroup(current, scopes);
  if (value === id) return current;
  if (splitHardwareGroup(value, scopes).scope) return value;
  if (scope) return scopedHardwareGroup(value, scope);
  const lower = value.toLowerCase();
  const exact = values.find(option => option.toLowerCase() === lower);
  if (exact) return exact;
  const matches = [...new Set(values.filter(option => hardwareGroupLabel(option, scopes).toLowerCase() === lower))];
  if (matches.length > 1) throw new Error(`Hardware group ${value} is used in multiple buildings. Select it from the opening’s hardware group list, or include its scope in the CSV.`);
  return matches[0] ?? value;
}

export function hardwareGroupChoices(values: readonly string[], scopes: readonly string[], current = "") {
  const choices = [...new Set([...values, current].filter(Boolean))].map(value => {
    const { id, scope } = splitHardwareGroup(value, scopes);
    return { value, id, scope };
  });
  const counts = new Map<string, number>();
  for (const { id } of choices) {
    const key = id.toLowerCase();
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return choices.map(choice => ({
    ...choice,
    section: (counts.get(choice.id.toLowerCase()) ?? 0) > 1 ? choice.scope || "No building scope" : "",
  }));
}
