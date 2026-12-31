"use client";

import { ChevronDown, ChevronRight, Pencil, Plus, Trash2, X } from "lucide-react";
import { Fragment, useEffect, useId, useMemo, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import { hardwareComponentFields } from "@/lib/catalog-settings";
import {
  appendHardwareTemplateComponents, filterHardwareTemplates, hardwareTemplateBrands, hardwareTemplateComponentLabel, hardwareTemplateComponentMatches,
  hardwareTemplateCatalog, hardwareTemplateHeading, hardwareTemplatePrepValue, linkedHardwareTemplateLine,
  maxHardwareTemplateComponents, selectHardwareTemplateComponent, validTemplateLines,
  type HardwareGroupTemplate, type HardwareTemplateLine,
} from "@/lib/hardware-group-library";
import type { Catalog } from "@/lib/types";
import { HardwareGroupBatchPicker } from "./hardware-group-batch-picker";
import { HardwareGroupComponentLookup } from "./hardware-group-component-lookup";
import type { useHardwareGroupLibrary } from "./use-hardware-group-library";
import styles from "./hardware-groups.module.css";

const emptyGroup = (): HardwareGroupTemplate => ({ id: "", name: "", family: "", finish: "", active: true, source_url: "", components: [] });

export function HardwareGroupSettings({ catalogs, demo, writable, library }: {
  catalogs: Catalog[];
  demo: boolean;
  writable: boolean;
  library: ReturnType<typeof useHardwareGroupLibrary>;
}) {
  const { groups: storedGroups, setGroups, loading, error } = library;
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [brand, setBrand] = useState("");
  const [component, setComponent] = useState("");
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set());
  const [draft, setDraft] = useState<HardwareGroupTemplate>();
  const [picking, setPicking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [failure, setFailure] = useState("");
  const canEdit = writable && !demo;
  const componentListId = useId();
  const groupListId = useId();
  const editorTitleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const editing = Boolean(draft);
  useEffect(() => {
    const modal = dialog.current;
    if (!editing || !modal) return;
    modal.showModal();
    return () => modal.close();
  }, [editing]);

  const componentCatalog = useMemo(() => hardwareTemplateCatalog(catalogs), [catalogs]);
  const groups = useMemo(() => storedGroups.map(group => ({
    ...group,
    components: group.components.map(line => {
      const option = componentCatalog.find(line);
      return option ? linkedHardwareTemplateLine(line, option) : line;
    }),
  })), [storedGroups, componentCatalog]);
  const { categories, brands, componentOptions } = useMemo(() => ({
    categories: [...new Set(groups.map(group => hardwareTemplateHeading(group).category))]
      .sort((a, b) => a.localeCompare(b)),
    brands: hardwareTemplateBrands(groups),
    componentOptions: [...new Set(groups.flatMap(group => group.components.map(hardwareTemplateComponentLabel)))]
      .filter(Boolean).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })),
  }), [groups]);
  const addedIds = picking ? new Set(draft?.components.map(line => componentCatalog.find(line)?.row.id ?? line.componentId)) : undefined;
  const visible = filterHardwareTemplates(groups, { query, category, brand, component });
  const allVisibleExpanded = visible.length > 0 && visible.every(group => expanded.has(group.id));
  const filtered = Boolean(query.trim() || category || brand || component.trim());

  function toggleGroup(id: string) {
    setExpanded(previous => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleVisibleGroups() {
    setExpanded(previous => {
      const next = new Set(previous);
      const collapse = visible.every(group => previous.has(group.id));
      for (const group of visible) {
        if (collapse) next.delete(group.id);
        else next.add(group.id);
      }
      return next;
    });
  }

  function openEditor(group: HardwareGroupTemplate) {
    setMessage("");
    setFailure("");
    setDraft(group);
  }

  function closeEditor() {
    dialog.current?.close();
    setPicking(false);
    setDraft(undefined);
  }

  function updateLine(index: number, line: HardwareTemplateLine) {
    setDraft(current => current && {
      ...current, components: current.components.map((item, at) => at === index ? line : item),
    });
  }

  function closePicker() {
    setPicking(false);
    addButton.current?.focus();
  }

  function addComponents(ids: string[]) {
    setDraft(current => current && {
      ...current, components: appendHardwareTemplateComponents(current.components, ids, componentCatalog),
    });
    closePicker();
  }

  async function save() {
    if (!draft || !canEdit || saving || picking) return;
    setMessage("");
    setFailure("");
    if (!draft.name.trim() || !validTemplateLines(draft.components)) {
      setFailure("Enter a group name and add at least one hardware component. Entered quantities must be greater than zero.");
      return;
    }
    setSaving(true);
    const values = {
      name: draft.name.trim(), family: draft.family.trim(), finish: draft.finish.trim(), active: draft.active,
      components: draft.components.map(line => {
        const option = componentCatalog.find(line);
        return option ? linkedHardwareTemplateLine(line, option) : line;
      }),
    };
    try {
      const table = supabase.from("hardware_group_templates");
      const result = await (draft.id ? table.update(values).eq("id", draft.id) : table.insert(values)).select("*").single();
      if (result.error) throw result.error;
      const saved = result.data as HardwareGroupTemplate;
      setGroups(rows => [...rows.filter(row => row.id !== saved.id), saved].sort((a, b) =>
        `${a.family} ${a.name} ${a.finish}`.localeCompare(`${b.family} ${b.name} ${b.finish}`)));
      setExpanded(previous => new Set([...previous, saved.id]));
      closeEditor();
      setMessage("Hardware group saved.");
    } catch (e) {
      setFailure((e as { message?: string }).message || "Could not save the hardware group.");
    } finally { setSaving(false); }
  }

  return <section className="panel">
    <div className="panel-heading">
      <div><h2>Hardware Groups</h2><p>Browse reusable hardware sets and their components.</p></div>
      {canEdit && <button type="button" className="button" onClick={() => openEditor(emptyGroup())}><Plus size={16} /> New hardware group</button>}
    </div>
    <div className={styles.library}>
      {error && <p className="error" role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
      {loading ? <p role="status">Loading hardware groups…</p> : <>
        <div className={styles.controls}>
          <label>Search groups<input type="search" placeholder="Group name or part number…" value={query}
            onChange={event => setQuery(event.target.value)} /></label>
          <label>Category<select value={category} onChange={event => setCategory(event.target.value)}>
            <option value="">All categories</option>
            {category && !categories.includes(category) && <option>{category}</option>}
            {categories.map(value => <option key={value}>{value}</option>)}
          </select></label>
          <label>Brand<select value={brand} onChange={event => setBrand(event.target.value)}>
            <option value="">All brands</option>
            {brand && !brands.includes(brand) && <option>{brand}</option>}
            {brands.map(value => <option key={value}>{value}</option>)}
          </select></label>
          <label>Hardware component<input type="search" list={componentListId} placeholder="Part number, name, or brand…"
            value={component} onChange={event => setComponent(event.target.value)} /></label>
          <datalist id={componentListId}>{componentOptions.map(value => <option key={value} value={value} />)}</datalist>
        </div>
        <div className={styles.listSummary}>
          <span role="status">{filtered ? `${visible.length} of ${groups.length} groups` : `${groups.length} ${groups.length === 1 ? "group" : "groups"}`}</span>
          <div className={styles.listSummaryActions}>
            {filtered && <button type="button" className="text-button" onClick={() => {
              setQuery("");
              setCategory("");
              setBrand("");
              setComponent("");
            }}>Clear filters</button>}
            {visible.length > 0 && <button type="button" className="text-button" aria-controls={groupListId} onClick={toggleVisibleGroups}>
              {allVisibleExpanded ? "Collapse all" : "Expand all"}
            </button>}
          </div>
        </div>
        <div className={`table-scroll ${styles.groupList}`} role="region" tabIndex={0} aria-label="Hardware group library">
          <table id={groupListId} className={styles.groupTable} aria-label="Hardware groups">
            <thead><tr><th scope="col">Group</th><th scope="col">Category</th>
              <th scope="col" className={styles.groupCount}>Components</th>
              {canEdit && <th scope="col" className={styles.editColumn}><span className="sr-only">Edit group</span></th>}
            </tr></thead>
            <tbody>{visible.map(group => {
              const { name, category } = hardwareTemplateHeading(group);
              const open = expanded.has(group.id);
              const Chevron = open ? ChevronDown : ChevronRight;
              const detailId = `${componentListId}-${group.id}`;
              const context = [group.family === category ? "" : group.family, group.finish, group.active ? "" : "Inactive"]
                .filter(Boolean).join(" · ");
              return <Fragment key={group.id}>
                <tr className={open ? styles.openGroup : undefined}>
                  <td>
                    <button type="button" className={styles.groupToggle} aria-expanded={open}
                      aria-controls={open ? detailId : undefined} onClick={() => toggleGroup(group.id)}>
                      <Chevron size={15} aria-hidden="true" />
                      <span>{name}{context && <small>{context}</small>}</span>
                    </button>
                  </td>
                  <td><span className={styles.groupCategory}>{category}</span></td>
                  <td className={styles.groupCount}>{group.components.length}</td>
                  {canEdit && <td className={styles.editColumn}>
                    <button type="button" className="icon-button" aria-label={`Edit group ${[name, context].filter(Boolean).join(", ")}`}
                      title="Edit group" onClick={() => openEditor(storedGroups.find(item => item.id === group.id) ?? group)}><Pencil size={15} aria-hidden="true" /></button>
                  </td>}
                </tr>
                {open && <tr className={styles.groupDetail}><td colSpan={canEdit ? 4 : 3}>
                  <div id={detailId} className={styles.detailPanel}>
                    <div className={`table-scroll ${styles.componentTable}`} role="region" tabIndex={0} aria-label="Group component details">
                      <table aria-label={`Components for ${name}`}>
                        <thead><tr><th scope="col">Component</th><th scope="col">Brand</th><th scope="col" className={styles.groupCount}>Qty</th>
                          {hardwareComponentFields.map(([, label]) => <th key={label} scope="col">{label}</th>)}
                        </tr></thead>
                        <tbody>{group.components.map((line, index) => {
                          const entry = componentCatalog.find(line)?.row;
                          const highlighted = component.trim() && hardwareTemplateComponentMatches(line, component);
                          return <tr key={index} className={highlighted ? styles.componentMatch : undefined}>
                            <td className="strong">{line.component}</td>
                            <td>{line.brand || "—"}</td>
                            <td className={styles.groupCount}>{line.qty ?? "—"}</td>
                            {hardwareComponentFields.map(([key]) => <td key={key}>{hardwareTemplatePrepValue(key, line, entry) || "—"}</td>)}
                          </tr>;
                        })}</tbody>
                      </table>
                    </div>
                  </div>
                </td></tr>}
              </Fragment>;
            })}
            {!visible.length && <tr><td colSpan={canEdit ? 4 : 3}>{filtered ? "No hardware groups match these filters." : "No hardware groups to display."}</td></tr>}
            </tbody>
          </table>
        </div>
      </>}
      {draft && <dialog ref={dialog} className={`editor ${styles.groupEditor}`} aria-labelledby={editorTitleId}
        onCancel={event => {
          event.preventDefault();
          if (picking) closePicker();
          else if (!saving) closeEditor();
        }}>
        <form onSubmit={event => { event.preventDefault(); void save(); }}>
          <header>
            <h2 id={editorTitleId}>{draft.id ? "Edit hardware group" : "New hardware group"}</h2>
            <button type="button" className="icon-button" aria-label="Close dialog" disabled={saving} onClick={closeEditor}><X size={20} /></button>
          </header>
          <div className={styles.editorBody}>
            {failure && <p className="error" role="alert">{failure}</p>}
            <fieldset disabled={saving} className={styles.editorFields}>
              <legend className="sr-only">Group details</legend>
              <div className={styles.groupDetails}>
                {([["name", "Name"], ["family", "Family"], ["finish", "Finish"]] as const).map(([key, label]) => <label key={key}>{label}
                  <input required={key === "name"} maxLength={key === "name" ? 160 : undefined} value={draft[key]}
                    onChange={event => setDraft({ ...draft, [key]: event.target.value })} />
                </label>)}
              </div>
              <label className={styles.availability}><input type="checkbox" checked={draft.active}
                onChange={event => setDraft({ ...draft, active: event.target.checked })} />Available when choosing a group</label>
            </fieldset>
            <fieldset disabled={saving} className={styles.editorFields}>
              <legend className="sr-only">Components</legend>
              <div className={styles.componentHeading}>
                <h3>Components <small>{draft.components.length}</small></h3>
                <button type="button" className="text-button" ref={addButton} aria-expanded={picking}
                  disabled={!picking && draft.components.length >= maxHardwareTemplateComponents}
                  onClick={() => picking ? closePicker() : setPicking(true)}>
                  {!picking && <Plus size={15} aria-hidden="true" />} {picking ? "Close catalog" : "Add components"}
                </button>
              </div>
              {picking && <HardwareGroupBatchPicker
                options={componentCatalog.options.filter(option => !addedIds?.has(option.row.id))}
                limit={maxHardwareTemplateComponents - draft.components.length} onAdd={addComponents} />}
              {draft.components.length > 0 ? <div className={styles.editorComponentList}>
                <div className={styles.editorColumnHeadings} aria-hidden="true">
                  <span>Component</span><span>Brand</span><span>Frame modifications</span><span>Door type</span><span>Door prep</span><span>Qty</span>
                </div>
                {draft.components.map((line, index) => {
                  const option = componentCatalog.find(line);
                  const name = line.component || `component ${index + 1}`;
                  return <div key={index} className={styles.editorComponent} role="group" aria-label={`Component ${index + 1}`}>
                    <HardwareGroupComponentLookup line={option ? linkedHardwareTemplateLine(line, option) : line}
                      index={index} options={componentCatalog.options}
                      onSelect={selected => updateLine(index, selectHardwareTemplateComponent(line, selected, option))} />
                    <dl className={styles.readonlyDetails}>
                      <div><dt>Brand</dt><dd>{(option ? option.brand : line.brand) || "—"}</dd></div>
                      {([["accessory", "Frame modifications"], ["type", "Door type"], ["prep", "Door prep"]] as const).map(([key, label]) =>
                        <div key={key}><dt>{label}</dt><dd>{hardwareTemplatePrepValue(key, line, option?.row) || "—"}</dd></div>)}
                    </dl>
                    <label className={styles.editorQty}><span>Qty</span>
                      <input aria-label={`Quantity for ${name}`} value={line.qty ?? ""} type="number" min="0.01" step="any"
                        onChange={event => updateLine(index, { ...line, qty: event.target.value === "" ? null : event.target.valueAsNumber })} />
                    </label>
                    <button type="button" className="icon-button" disabled={picking}
                      title="Remove component" aria-label={`Remove ${name}`}
                      onClick={() => setDraft({ ...draft, components: draft.components.filter((_, at) => at !== index) })}>
                      <Trash2 size={16} aria-hidden="true" />
                    </button>
                  </div>;
                })}
              </div> : !picking && <p className={styles.noEditorComponents}>No components added.</p>}
            </fieldset>
          </div>
          <footer>
            <button type="button" className="button secondary" disabled={saving} onClick={closeEditor}>Cancel</button>
            <button className="button" type="submit" disabled={saving || picking}>{saving ? "Saving…" : "Save hardware group"}</button>
          </footer>
        </form>
      </dialog>}
    </div>
  </section>;
}
