"use client";

import { Plus, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { readAll, supabase } from "@/lib/supabase";
import { hardwareComponentFields } from "@/lib/catalog-settings";
import type { Catalog } from "@/lib/types";
import styles from "./hardware-groups.module.css";

type Group = { id: string; name: string; category_id: string };
type ComponentLine = { component_id: string; quantity: number };
type GroupDraft = Group & { components: ComponentLine[] };

export function StandardHardwareGroupSettings({ catalogs, categories, demo, writable }: {
  catalogs: Catalog[];
  categories: Catalog[];
  demo: boolean;
  writable: boolean;
}) {
  const [groups, setGroups] = useState<Group[]>([]);
  const [loading, setLoading] = useState(!demo);
  const [opening, setOpening] = useState(false);
  const [saving, setSaving] = useState(false);
  const [query, setQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [draft, setDraft] = useState<GroupDraft>();
  const [picking, setPicking] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [demoLines, setDemoLines] = useState<Record<string, ComponentLine[]>>({});

  useEffect(() => {
    if (demo) return;
    let current = true;
    void readAll<Group>("standard_hardware_groups", "id").then(result => {
      if (!current) return;
      if (result.error) setError(result.error.message);
      else setGroups(result.data);
      setLoading(false);
    });
    return () => { current = false; };
  }, [demo]);

  const catalog = useMemo(() => {
    const brands = new Map(catalogs.filter(row => row.category === "Hardware brands")
      .map(row => [row.id, row.value]));
    const components = catalogs.filter(row => row.category === "Hardware components")
      .sort((a, b) => a.value.localeCompare(b.value));
    return { brands, components, byId: new Map(components.map(row => [row.id, row])) };
  }, [catalogs]);
  const categoryName = new Map(categories.map(row => [row.id, row.value]));
  const search = query.trim().toLowerCase();
  const visibleGroups = groups.filter(group =>
    (!categoryFilter || group.category_id === categoryFilter) && group.name.toLowerCase().includes(search))
    .sort((a, b) => a.name.localeCompare(b.name));

  function openDraft(next?: GroupDraft) {
    setDraft(next);
    setPicking(false);
    setError("");
    setStatus("");
  }

  async function openGroup(id: string) {
    const group = groups.find(item => item.id === id);
    openDraft();
    if (!group) return;
    if (demo) {
      openDraft({ ...group, components: demoLines[id] ?? [] });
      return;
    }
    setOpening(true);
    try {
      const result = await readAll<ComponentLine>("standard_hardware_group_components", "component_id", { column: "group_id", value: id });
      if (result.error) throw result.error;
      setDraft({ ...group, components: result.data });
    } catch (error) {
      setError((error as { message?: string }).message || "Could not open the group.");
    } finally {
      setOpening(false);
    }
  }

  async function save() {
    if (!draft || !writable || saving) return;
    setError("");
    setStatus("");
    const { components, ...group } = { ...draft, name: draft.name.trim() };
    if (!group.name || !group.category_id) {
      setError("Enter a name and choose a category.");
      return;
    }
    setSaving(true);
    try {
      if (demo) {
        setDemoLines(rows => ({ ...rows, [group.id]: components }));
      } else {
        const { error } = await supabase.rpc("save_standard_hardware_group", {
          group_id: group.id, group_name: group.name, group_category_id: group.category_id,
          group_components: components,
        });
        if (error?.code === "23505") throw new Error("A group with that name already exists in this category.");
        if (error?.code === "23503") throw new Error("A selected category or component is no longer available. Reload Settings and try again.");
        if (error) throw error;
      }
      setGroups(rows => [...rows.filter(row => row.id !== group.id), group]);
      setDraft({ ...group, components });
      setStatus("Standard hardware group saved.");
    } catch (error) {
      setError((error as { message?: string }).message || "Could not save the group.");
    } finally {
      setSaving(false);
    }
  }

  const currentGroup = groups.find(group => group.id === draft?.id);
  const listedGroups = currentGroup && !visibleGroups.includes(currentGroup)
    ? [currentGroup, ...visibleGroups] : visibleGroups;

  return <section className="panel">
    <div className="panel-heading">
      <div><h2>Standard Hardware Groups</h2><p>Build reusable groups from the hardware component catalog.</p></div>
      {writable && <button type="button" className="button" disabled={loading || opening || saving}
        onClick={() => openDraft({ id: crypto.randomUUID(), name: "", category_id: "", components: [] })}>
        <Plus size={16} /> New group
      </button>}
    </div>
    <div className={styles.library}>
      {loading && <p role="status">Loading standard hardware groups…</p>}
      {opening && <p role="status">Loading group components…</p>}
      {error && <p role="alert" className="error">{error}</p>}
      {status && <p role="status">{status}</p>}
      <div className={styles.controls}>
        <label>Find groups<input type="search" value={query} onChange={event => setQuery(event.target.value)} /></label>
        <label>Filter by category<select value={categoryFilter} onChange={event => setCategoryFilter(event.target.value)}>
          <option value="">All categories</option>
          {categories.map(category => <option key={category.id} value={category.id}>{category.value}</option>)}
        </select></label>
        <label>Open group<select value={currentGroup?.id ?? ""} disabled={loading || opening || saving}
          onChange={event => void openGroup(event.target.value)}>
          <option value="">{listedGroups.length ? "Choose a group" : "No groups found"}</option>
          {listedGroups.map(group => <option key={group.id} value={group.id}>{group.name} · {categoryName.get(group.category_id)}</option>)}
        </select></label>
      </div>

      {draft && <form onSubmit={event => { event.preventDefault(); if (!picking) void save(); }}>
        <fieldset disabled={!writable || saving} className={styles.fields}>
          <div className={styles.controls}>
            <label>Group name<input required maxLength={160} value={draft.name}
              onChange={event => setDraft({ ...draft, name: event.target.value })} /></label>
            <label>Category<select required value={draft.category_id}
              onChange={event => setDraft({ ...draft, category_id: event.target.value })}>
              <option value="">{categories.length ? "Choose a category" : "Add a category in Settings first"}</option>
              {categories.map(category => <option key={category.id} value={category.id}>{category.value}</option>)}
            </select></label>
          </div>
          <div className={styles.componentHeading}>
            <h3>Components <small>({draft.components.length})</small></h3>
            {writable && <button type="button" className="button secondary" aria-expanded={picking}
              onClick={() => setPicking(!picking)}>{picking ? "Close catalog" : "Add components"}</button>}
          </div>
          {picking && <ComponentPicker catalog={catalog} lines={draft.components} onAdd={ids => {
            setDraft({ ...draft, components: [...draft.components, ...ids.map(component_id => ({ component_id, quantity: 1 }))] });
            setPicking(false);
          }} />}
          {draft.components.length > 0 ? <div className={`table-scroll ${styles.componentTable}`}>
            <table>
              <thead><tr>
                <th>Component</th><th>Brand</th><th>Qty</th>
                {hardwareComponentFields.map(([, label]) => <th key={label}>{label}</th>)}
                {writable && <th>Actions</th>}
              </tr></thead>
              <tbody>{draft.components.map(line => {
                const component = catalog.byId.get(line.component_id);
                const name = component?.value ?? "Unavailable component";
                return <tr key={line.component_id}>
                  <td className="strong">{name}</td>
                  <td>{catalog.brands.get(component?.brand_id ?? "") || "—"}</td>
                  <td>{writable ? <input className={styles.quantity} aria-label={`Quantity for ${name}`} type="number"
                    required min={1} max={2147483647} step={1} value={line.quantity || ""}
                    onChange={event => {
                      const quantity = event.target.valueAsNumber || 0;
                      setDraft({ ...draft, components: draft.components.map(item =>
                        item.component_id === line.component_id ? { ...item, quantity } : item) });
                    }} /> : line.quantity}</td>
                  {hardwareComponentFields.map(([key]) => <td key={key}>{component?.[key] || "—"}</td>)}
                  {writable && <td><button type="button" className="icon-button" aria-label={`Remove ${name}`}
                    onClick={() => setDraft({ ...draft, components: draft.components.filter(item => item.component_id !== line.component_id) })}>
                    <Trash2 size={16} />
                  </button></td>}
                </tr>;
              })}</tbody>
            </table>
          </div> : <p>No components added.</p>}
          {writable && <div className={styles.actions}>
            <button type="submit" className="button" disabled={picking}>{saving ? "Saving…" : "Save group"}</button>
            <button type="button" className="button secondary" onClick={() => openDraft()}>Cancel</button>
          </div>}
        </fieldset>
      </form>}
    </div>
  </section>;
}

function ComponentPicker({ catalog, lines, onAdd }: {
  catalog: { brands: Map<string, string>; components: Catalog[] };
  lines: ComponentLine[];
  onAdd: (ids: string[]) => void;
}) {
  const [query, setQuery] = useState("");
  const [brand, setBrand] = useState("");
  const [type, setType] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const added = new Set(lines.map(line => line.component_id));
  const available = catalog.components.filter(row => !added.has(row.id));
  const types = Array.from(new Set(available.map(row => row.type).filter(Boolean) as string[])).sort();
  const brands = Array.from(new Set(available.map(row => row.brand_id).filter(Boolean) as string[]))
    .sort((a, b) => (catalog.brands.get(a) ?? "").localeCompare(catalog.brands.get(b) ?? ""));
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const results = available.filter(row => {
    if ((brand && row.brand_id !== brand) || (type && row.type !== type)) return false;
    const text = [row.value, row.description, catalog.brands.get(row.brand_id ?? ""),
      ...hardwareComponentFields.map(([key]) => row[key])].join(" ").toLowerCase();
    return terms.every(term => text.includes(term));
  });
  return <div className={styles.componentPicker}>
    <div className={styles.controls}>
      <label>Search components<input type="search" value={query} onChange={event => setQuery(event.target.value)} /></label>
      <label>Brand<select value={brand} onChange={event => setBrand(event.target.value)}>
        <option value="">All brands</option>
        {brands.map(id => <option key={id} value={id}>{catalog.brands.get(id)}</option>)}
      </select></label>
      <label>Type<select value={type} onChange={event => setType(event.target.value)}>
        <option value="">All types</option>
        {types.map(value => <option key={value} value={value}>{value}</option>)}
      </select></label>
    </div>
    <div className={`table-scroll ${styles.pickerResults}`} tabIndex={0} aria-label="Matching hardware components" role="region">
      <table>
        <thead><tr><th>Select</th><th>Component</th><th>Brand</th>
          {hardwareComponentFields.map(([, label]) => <th key={label}>{label}</th>)}
        </tr></thead>
        <tbody>{results.map(row => <tr key={row.id}>
          <td><input type="checkbox" aria-label={`Select ${row.value}`} checked={selected.includes(row.id)}
            onChange={event => setSelected(ids => event.target.checked ? [...ids, row.id] : ids.filter(id => id !== row.id))} /></td>
          <td>{row.value}</td><td>{catalog.brands.get(row.brand_id ?? "") || "—"}</td>
          {hardwareComponentFields.map(([key]) => <td key={key}>{row[key] || "—"}</td>)}
        </tr>)}
        {!results.length && <tr><td colSpan={6}>No available components match these filters.</td></tr>}</tbody>
      </table>
    </div>
    <div className={styles.componentHeading}>
      <small role="status">{results.length} matching · {selected.length} selected</small>
      <button type="button" className="button" disabled={selected.length === 0}
        onClick={() => onAdd(selected)}>Add selected</button>
    </div>
  </div>;
}
