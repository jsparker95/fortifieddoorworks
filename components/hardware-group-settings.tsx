"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabase";
import { hardwareTemplateFields, validTemplateLines, type HardwareGroupTemplate, type HardwareTemplateLine } from "@/lib/hardware-group-library";
import { useHardwareGroupLibrary } from "./use-hardware-group-library";
import styles from "./hardware-groups.module.css";

const emptyLine = (): HardwareTemplateLine => ({ brand: "", component: "", qty: null });
const emptyGroup = (): HardwareGroupTemplate => ({ id: "", name: "", family: "", finish: "", active: true, source_url: "", components: [emptyLine()] });

export function HardwareGroupSettings({ demo, writable }: { demo: boolean; writable: boolean }) {
  const { groups, setGroups, loading, error } = useHardwareGroupLibrary(!demo);
  const [query, setQuery] = useState("");
  const [draft, setDraft] = useState<HardwareGroupTemplate>();
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [failure, setFailure] = useState("");
  const visible = groups.filter(group => [group.name, group.family, group.finish].join(" ").toLowerCase().includes(query.toLowerCase().trim()));
  const canEdit = writable && !demo;

  async function save() {
    if (!draft || !canEdit || saving) return;
    setMessage("");
    setFailure("");
    if (!draft.name.trim() || !validTemplateLines(draft.components)) {
      setFailure("Enter a group name and component descriptions. Quantities must be greater than zero.");
      return;
    }
    setSaving(true);
    const values = {
      name: draft.name.trim(), family: draft.family.trim(), finish: draft.finish.trim(), active: draft.active,
      components: draft.components.map(line => ({ ...line, brand: line.brand.trim(), component: line.component.trim() })),
    };
    try {
      const table = supabase.from("hardware_group_templates");
      const result = await (draft.id ? table.update(values).eq("id", draft.id) : table.insert(values)).select("*").single();
      if (result.error) throw result.error;
      const saved = result.data as HardwareGroupTemplate;
      setGroups(rows => [...rows.filter(row => row.id !== saved.id), saved].sort((a, b) =>
        `${a.family} ${a.name} ${a.finish}`.localeCompare(`${b.family} ${b.name} ${b.finish}`)));
      setDraft(saved);
      setMessage("Hardware group saved.");
    } catch (e) {
      setFailure((e as { message?: string }).message || "Could not save the hardware group.");
    } finally { setSaving(false); }
  }

  return <section className="panel">
    <div className="panel-heading">
      <div><h2>Hardware Groups</h2><p>Reusable component sets from Standard Hardware Groups and your own templates.</p></div>
      {canEdit && <button type="button" className="button" disabled={saving} onClick={() => setDraft(emptyGroup())}>New hardware group</button>}
    </div>
    <div className={styles.library}>
      {error && <p className="error" role="alert">{error}</p>}
      {failure && <p className="error" role="alert">{failure}</p>}
      {message && <p role="status">{message}</p>}
      {loading ? <p role="status">Loading hardware groups…</p> : <div className={styles.controls}>
        <label>Find groups<input type="search" value={query} onChange={event => setQuery(event.target.value)} /></label>
        <label>Group<select value={draft?.id ?? ""} disabled={saving} onChange={event => {
          setDraft(groups.find(group => group.id === event.target.value)); setMessage(""); setFailure("");
        }}>
          <option value="">Choose a group ({visible.length})</option>
          {visible.map(group => <option key={group.id} value={group.id}>{[group.family, group.name, group.finish].filter(Boolean).join(" · ")}{group.active ? "" : " (inactive)"}</option>)}
        </select></label>
      </div>}
      {draft && <form onSubmit={event => { event.preventDefault(); void save(); }}>
        <fieldset disabled={!canEdit || saving} className={styles.fields}>
          <div className={styles.controls}>
            {(["name", "family", "finish"] as const).map(key => <label key={key}>{key[0].toUpperCase() + key.slice(1)}
              <input required={key === "name"} maxLength={key === "name" ? 160 : undefined} value={draft[key]}
                onChange={event => setDraft({ ...draft, [key]: event.target.value })} />
            </label>)}
            <label className={styles.check}><input type="checkbox" checked={draft.active}
              onChange={event => setDraft({ ...draft, active: event.target.checked })} />Available when choosing a group</label>
          </div>
          <div className={styles.components}>
            {draft.components.map((line, index) => <fieldset key={index} className={styles.line}>
              <legend>Component {index + 1}</legend>
              {hardwareTemplateFields.map(([key, label]) => <label key={key}>{label}
                <input value={line[key] ?? ""} required={key === "component"} type={key === "qty" ? "number" : "text"}
                  min={key === "qty" ? "0.01" : undefined} step={key === "qty" ? "any" : undefined}
                  onChange={event => {
                    const value = key === "qty" ? event.target.value === "" ? null : event.target.valueAsNumber : event.target.value;
                    setDraft({ ...draft, components: draft.components.map((item, at) => at === index ? { ...item, [key]: value } : item) });
                  }} />
              </label>)}
              {canEdit && <button type="button" className="button secondary" disabled={draft.components.length === 1}
                onClick={() => setDraft({ ...draft, components: draft.components.filter((_, at) => at !== index) })}>Remove component</button>}
            </fieldset>)}
          </div>
          {canEdit && <div className={styles.actions}>
            <button type="button" className="button secondary" disabled={draft.components.length >= 100}
              onClick={() => setDraft({ ...draft, components: [...draft.components, emptyLine()] })}>Add component</button>
            <button className="button" type="submit">{saving ? "Saving…" : "Save hardware group"}</button>
          </div>}
        </fieldset>
        {draft.source_url && <a className="inline-link" href={draft.source_url} target="_blank" rel="noreferrer">Original workbook rows</a>}
      </form>}
    </div>
  </section>;
}
