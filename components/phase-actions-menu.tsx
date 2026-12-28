"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ArrowUpRight, Ellipsis, Pencil, Trash2 } from "lucide-react";

export function PhaseActionsMenu({ phaseName, onOpen, onRename, onDelete, deleteDisabled }: {
  phaseName: string;
  onOpen: () => void;
  onRename: () => void;
  onDelete?: () => void;
  deleteDisabled: boolean;
}) {
  const [open, setOpen] = useState(false);
  const actionsId = useId();
  const container = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    function dismissOutside(event: PointerEvent) {
      if (event.target instanceof Node && !container.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener("pointerdown", dismissOutside);
    return () => document.removeEventListener("pointerdown", dismissOutside);
  }, [open]);

  function dismiss() {
    setOpen(false);
    trigger.current?.focus();
  }

  function run(action: () => void) {
    dismiss();
    action();
  }

  return (
    <div className="phase-actions" ref={container}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape" && open) {
          event.stopPropagation();
          dismiss();
        }
      }}>
      <button type="button" className="icon-button phase-actions-trigger" ref={trigger}
        aria-label={`Actions for ${phaseName}`} aria-expanded={open} aria-controls={actionsId}
        onClick={() => setOpen((previous) => !previous)}>
        <Ellipsis size={20} aria-hidden="true" />
      </button>
      <div id={actionsId} className="phase-actions-panel" hidden={!open} role="group" aria-label={`Actions for ${phaseName}`}>
        <button type="button" onClick={() => run(onOpen)}>
          <ArrowUpRight size={16} aria-hidden="true" /> Open phase
        </button>
        <button type="button" onClick={() => run(onRename)}>
          <Pencil size={16} aria-hidden="true" /> Rename phase
        </button>
        {onDelete && <button type="button" className="phase-actions-delete" disabled={deleteDisabled} onClick={() => run(onDelete)}>
          <Trash2 size={16} aria-hidden="true" /> Delete phase
        </button>}
      </div>
    </div>
  );
}
