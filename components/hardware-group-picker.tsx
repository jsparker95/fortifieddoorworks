"use client";

import { useState } from "react";
import { hardwareTemplateFields, suggestHardwareGroups, validTemplateLines, type HardwareGroupTemplate } from "@/lib/hardware-group-library";
import { hardwareGroupLabel, hardwareGroupScopes } from "@/lib/hardware-group-id";
import type { Row } from "@/lib/types";
import { useHardwareGroupLibrary } from "./use-hardware-group-library";
import styles from "./hardware-groups.module.css";

export type AddHardwareGroup = (template: HardwareGroupTemplate, groupId: string, openingId?: string) => Promise<void>;

export function HardwareGroupPicker({ openings, onAdd, suggested = false }: {
  openings: Row[];
  onAdd: AddHardwareGroup;
  suggested?: boolean;
}) {
  const { groups, loading, error } = useHardwareGroupLibrary(true);
  const [selectedOpening, setSelectedOpening] = useState<string>();
  const [selectedGroup, setSelectedGroup] = useState("");
  const [groupId, setGroupId] = useState<string>();
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [failure, setFailure] = useState("");
  const liveOpenings = openings.filter(row => !row.deleted);
  const available = groups.filter(group => group.active);
  const opening = selectedOpening === undefined && suggested
    ? liveOpenings.find(row => suggestHardwareGroups(available, row).length > 0)
    : liveOpenings.find(row => row.id === selectedOpening);
  const matching = suggested ? suggestHardwareGroups(available, opening).slice(0, 8) : [];
  const otherGroups = available.filter(group => !matching.includes(group));
  const template = available.find(group => group.id === selectedGroup);
  const groupScopes = hardwareGroupScopes({ openings });
  const currentId = hardwareGroupLabel(opening?.group, groupScopes);
  const id = groupId ?? (currentId || (template ? [template.name, template.family, template.finish].filter(Boolean).join(" · ") : ""));
  const complete = template && validTemplateLines(template.components, true);
  const groupLabel = (group: HardwareGroupTemplate) => [group.family, group.name, group.finish].filter(Boolean).join(" · ");

  function option(group: HardwareGroupTemplate) {
    return <option key={group.id} value={group.id}>{groupLabel(group)}</option>;
  }

  function selectGroup(id: string) {
    setSelectedGroup(id);
    setGroupId(undefined);
  }

  async function add() {
    if (!template || !complete || saving) return;
    setFailure("");
    setMessage("");
    setSaving(true);
    try {
      await onAdd(template, id, opening?.id);
      const label = hardwareGroupLabel(id, groupScopes);
      setMessage(opening ? `Added group ${label} and assigned it to ${opening.name}.` : `Added group ${label} to Hardware.`);
      setSelectedGroup("");
      setGroupId(undefined);
    } catch (e) {
      setFailure(e instanceof Error ? e.message : "Could not add the hardware group.");
    } finally { setSaving(false); }
  }

  return <div className={styles.picker}>
    {suggested ? <><h3>Review suggested hardware groups</h3><p>The extraction found no hardware schedule. Choose an opening to look for matching groups, then review the components before adding one.</p></>
      : <p>Copy a library group into this phase. Select an opening to assign it now.</p>}
    {error && <p role="alert">{error}</p>}
    {failure && <p className="error" role="alert">{failure}</p>}
    {message && <p role="status">{message}</p>}
    {loading ? <p role="status">Loading hardware groups…</p> : available.length ? <>
      <div className={styles.controls}>
        <label>Opening<select value={opening?.id ?? ""} disabled={saving} onChange={event => {
          setSelectedOpening(event.target.value); setSelectedGroup(""); setGroupId(undefined);
        }}>
          <option value="">Add without assigning an opening</option>
          {liveOpenings.map(row => <option value={row.id} key={row.id}>{[row.name, row.room, row.sourceBuilding].filter(Boolean).join(" · ")}</option>)}
        </select></label>
        <label>Library group<select aria-label="Library group" value={selectedGroup} disabled={saving} onChange={event => selectGroup(event.target.value)}>
          <option value="">Choose a hardware group</option>
          {matching.length > 0 && <optgroup label="Matches opening details">{matching.map(option)}</optgroup>}
          {otherGroups.length > 0 && <optgroup label={matching.length ? "Other library groups" : "All library groups"}>{otherGroups.map(option)}</optgroup>}
        </select></label>
        <label>Phase group ID<input value={id} disabled={saving} onChange={event => setGroupId(event.target.value)} /></label>
      </div>
      {matching.length > 0 && <div className={styles.actions} role="group" aria-label="Suggested matches">
        {matching.map(group => <button key={group.id} type="button" className="button secondary"
          aria-pressed={group.id === selectedGroup} disabled={saving} onClick={() => selectGroup(group.id)}>{groupLabel(group)}</button>)}
      </div>}
      {suggested && opening && !matching.length && <p>No close match from this opening’s details. Choose a group from the library if one applies.</p>}
      {template && <>
        <ul className={styles.preview} aria-label="Components to review">
          {template.components.map((line, index) => <li key={index}>
            <strong>{line.qty === null ? "Qty missing" : `${line.qty} ×`}</strong> {[line.brand, line.component].filter(Boolean).join(" ")}
            <small>{hardwareTemplateFields.slice(3).flatMap(([field, label]) => line[field] ? [`${label}: ${line[field]}`] : []).join(" · ")}</small>
          </li>)}
        </ul>
        {currentId && currentId !== hardwareGroupLabel(id, groupScopes) && <p>This changes the hardware group on opening {opening?.name} from {currentId} to {hardwareGroupLabel(id, groupScopes) || "the new group"}.</p>}
        {!complete && <p>Fill in the missing component quantity in Settings before adding this group.</p>}
        <button type="button" className="button" disabled={saving || !complete || !id.trim()} onClick={() => void add()}>
          {saving ? "Saving…" : "Add reviewed group"}
        </button>
      </>}
    </> : !error && <p>No active hardware groups are available.</p>}
  </div>;
}
