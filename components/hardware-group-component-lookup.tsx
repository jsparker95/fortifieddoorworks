"use client";

import { ChevronDown, Search } from "lucide-react";
import { useId, useRef, useState } from "react";
import { hardwareTemplateComponentMatches, type HardwareTemplateComponent, type HardwareTemplateLine } from "@/lib/hardware-group-library";
import styles from "./hardware-groups.module.css";

export function HardwareGroupComponentLookup({ line, index, options, onSelect }: {
  line: HardwareTemplateLine;
  index: number;
  options: HardwareTemplateComponent[];
  onSelect: (option: HardwareTemplateComponent) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [highlight, setHighlight] = useState(0);
  const button = useRef<HTMLButtonElement>(null);
  const listId = useId();
  const matches = open ? options.filter(({ row, brand }) =>
    hardwareTemplateComponentMatches({ component: [row.value, row.description].filter(Boolean).join(" "), brand, qty: null }, query)) : [];
  const label = `Component ${index + 1}`;

  function choose(option: HardwareTemplateComponent) {
    onSelect(option);
    setOpen(false);
    button.current?.focus();
  }

  return <div className={styles.lookup} onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
  }}>
    <button ref={button} type="button" className={styles.lookupButton} aria-expanded={open}
      aria-controls={open ? listId : undefined} aria-label={`${label}: ${line.component || "Choose component"}`}
      onClick={() => { setQuery(""); setHighlight(0); setOpen(!open); }}>
      <span>{line.component || "Choose component"}</span><ChevronDown size={15} aria-hidden="true" />
    </button>
    {open && <div className={styles.lookupPanel}>
      <div className={styles.lookupSearch}>
        <Search size={15} aria-hidden="true" />
        <input autoFocus type="text" role="combobox" aria-label="Search hardware components"
          aria-expanded="true" aria-autocomplete="list" aria-controls={listId}
          aria-activedescendant={matches[highlight] ? `${listId}-${highlight}` : undefined}
          placeholder="Part number, description, or brand…" value={query}
          onChange={event => {
            setQuery(event.target.value);
            setHighlight(0);
            document.getElementById(listId)?.scrollTo(0, 0);
          }}
          onKeyDown={event => {
            if (event.key === "Escape") {
              event.preventDefault();
              event.stopPropagation();
              setOpen(false);
              button.current?.focus();
            } else if (event.key === "Enter") {
              event.preventDefault();
              const match = matches[highlight];
              if (match) choose(match);
            } else if ((event.key === "ArrowDown" || event.key === "ArrowUp") && matches.length) {
              event.preventDefault();
              const next = Math.max(0, Math.min(matches.length - 1, highlight + (event.key === "ArrowDown" ? 1 : -1)));
              setHighlight(next);
              document.getElementById(`${listId}-${next}`)?.scrollIntoView({ block: "nearest" });
            }
          }} />
      </div>
      <ul id={listId} role="listbox" aria-label="Matching hardware components" className={styles.lookupOptions}>
        {matches.map((option, at) => <li key={option.row.id} id={`${listId}-${at}`} role="option"
          aria-selected={at === highlight}
          onMouseDown={event => event.preventDefault()} onClick={() => choose(option)}>
          <strong>{option.row.value}</strong>
          {(option.brand || option.row.description) && <small>{[option.brand, option.row.description].filter(Boolean).join(" · ")}</small>}
        </li>)}
      </ul>
      {!matches.length && <p role="status" className={styles.lookupEmpty}>No matching hardware components.</p>}
    </div>}
  </div>;
}
