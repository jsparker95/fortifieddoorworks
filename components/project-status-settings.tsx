"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabase";
import type { ProjectStatus } from "@/lib/project-statuses";

export function ProjectStatusSettings({ entries, onChange, writable, demo }: {
  entries: ProjectStatus[];
  onChange: (entry: ProjectStatus) => void;
  writable: boolean;
  demo: boolean;
}) {
  const [editing, setEditing] = useState<ProjectStatus | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const parents = entries.filter((entry) => !entry.parent_id);
  async function save() {
    if (!editing || saving || !writable) return;
    const entry = { ...editing, name: editing.name.trim() };
    if (!entry.name) return;
    setSaving(true);
    setError("");
    try {
      if (demo) {
        if (entries.some((row) => row.id !== entry.id && row.parent_id === entry.parent_id && row.name.toLowerCase() === entry.name.toLowerCase())) {
          throw new Error("A status with that name already exists at this level.");
        }
        onChange({ ...entry, id: entry.id || crypto.randomUUID() });
      } else {
        const table = supabase.from("project_statuses");
        const result = await (entry.id
          ? table.update({ name: entry.name, enabled: entry.enabled }).eq("id", entry.id)
          : table.insert({ name: entry.name, parent_id: entry.parent_id, enabled: entry.enabled }))
          .select().single();
        if (result.error) throw result.error;
        onChange(result.data as ProjectStatus);
      }
      setEditing(null);
    } catch (failure) {
      setError((failure as { message?: string }).message || "Could not save the status.");
    } finally {
      setSaving(false);
    }
  }
  function start(entry: ProjectStatus = { id: "", name: "", parent_id: null, enabled: true }) {
    setError("");
    setEditing(entry);
  }
  return <section className="panel">
    <div className="panel-heading"><div><h2>Project statuses</h2><p>Disabled statuses and their substatuses are hidden from new assignments and filters. Reassign existing projects from Project details.</p></div>
      {writable && <button className="button" onClick={() => start()}>Add status or substatus</button>}
    </div>
    {editing && <form className="form-grid" onSubmit={(event) => { event.preventDefault(); void save(); }}>
      <label>Name<input required maxLength={80} value={editing.name} onChange={(event) => setEditing({ ...editing, name: event.target.value })} /></label>
      {!editing.id && <label>Parent status<select value={editing.parent_id || ""} onChange={(event) => setEditing({ ...editing, parent_id: event.target.value || null })}>
        <option value="">Top-level status</option>
        {parents.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
      </select></label>}
      <label>Enabled<input type="checkbox" checked={editing.enabled} onChange={(event) => setEditing({ ...editing, enabled: event.target.checked })} /></label>
      <div className="actions"><button className="button" disabled={saving}>Save status</button>
        <button className="button secondary" type="button" disabled={saving} onClick={() => setEditing(null)}>Cancel</button></div>
      {error && <p role="alert">{error}</p>}
    </form>}
    <table className="catalog-table"><thead><tr><th>Status</th><th>Availability</th>{writable && <th>Actions</th>}</tr></thead>
      <tbody>{parents.flatMap((parent) => [parent, ...entries.filter((entry) => entry.parent_id === parent.id)].map((entry) =>
        <tr key={entry.id}><td>{entry.parent_id ? <span style={{ paddingInlineStart: "1.25rem" }}>{entry.name}</span> : <strong>{entry.name}</strong>}</td>
          <td>{!entry.enabled ? "Disabled" : parents.some((parent) => parent.id === entry.parent_id && !parent.enabled) ? "Parent disabled" : "Enabled"}</td>
          {writable && <td><button type="button" className="button secondary" disabled={saving} aria-label={`Edit ${entry.name}`} onClick={() => start(entry)}>Edit</button></td>}
        </tr>
      ))}</tbody>
    </table>
  </section>;
}
