"use client";

import { useState } from "react";
import { hardwareComponentFields } from "@/lib/catalog-settings";
import type { HardwareTemplateComponent } from "@/lib/hardware-group-library";
import styles from "./hardware-groups.module.css";

export function HardwareGroupBatchPicker({ options, limit, onAdd }: {
  options: HardwareTemplateComponent[];
  limit?: number;
  onAdd: (ids: string[]) => void;
}) {
  const [query, setQuery] = useState("");
  const [brand, setBrand] = useState("");
  const [type, setType] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const types = [...new Set(options.flatMap(({ row }) => row.type ? [row.type] : []))].sort();
  const brands = [...new Set(options.map(option => option.brand).filter(Boolean))].sort();
  const atLimit = limit !== undefined && selected.length >= limit;
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const results = options.filter(({ row, brand: name }) => {
    if ((brand && name !== brand) || (type && row.type !== type)) return false;
    const text = [row.value, row.description, name,
      ...hardwareComponentFields.map(([key]) => row[key])].join(" ").toLowerCase();
    return terms.every(term => text.includes(term));
  });
  return <section className={styles.componentPicker} aria-label="Choose components to add">
    <div className={styles.controls}>
      <label>Search components<input autoFocus type="search" placeholder="Part number, description, or brand…" value={query} onChange={event => setQuery(event.target.value)} /></label>
      <label>Brand<select value={brand} onChange={event => setBrand(event.target.value)}>
        <option value="">All brands</option>
        {brands.map(name => <option key={name}>{name}</option>)}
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
        <tbody>{results.map(({ row, brand: name }) => <tr key={row.id}>
          <td><input type="checkbox" aria-label={`Select ${row.value}${name ? `, ${name}` : ""}`} checked={selected.includes(row.id)}
            disabled={atLimit && !selected.includes(row.id)}
            onChange={event => setSelected(ids => event.target.checked ? [...ids, row.id] : ids.filter(id => id !== row.id))} /></td>
          <td>{row.value}{row.description && <small className={styles.pickerDescription}>{row.description}</small>}</td><td>{name || "—"}</td>
          {hardwareComponentFields.map(([key]) => <td key={key}>{row[key] || "—"}</td>)}
        </tr>)}
        {!results.length && <tr><td colSpan={6}>No available components match these filters.</td></tr>}</tbody>
      </table>
    </div>
    <div className={styles.componentHeading}>
      <small role="status">{results.length} matching · {selected.length} selected{atLimit && " · Group limit reached"}</small>
      <button type="button" className="button" disabled={selected.length === 0}
        onClick={() => onAdd(selected)}>Add selected</button>
    </div>
  </section>;
}
