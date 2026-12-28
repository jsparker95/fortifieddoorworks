"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { ArrowUpRight, Ellipsis, Pencil, Trash2 } from "lucide-react";

export function PhaseActionsMenu({ phaseName, onOpen, onRename, onDelete, deleteDisabled }: {
  phaseName: string;
  onOpen: () => void;
  onRename: () => void;
  onDelete?: () => void;
  deleteDisabled: boolean;
}) {
  return (
    <OverflowActionsMenu label={`Actions for ${phaseName}`} actions={[
      { name: "Open phase", icon: <ArrowUpRight size={16} aria-hidden="true" />, onClick: onOpen },
      { name: "Rename phase", icon: <Pencil size={16} aria-hidden="true" />, onClick: onRename },
      ...(onDelete ? [{
        name: "Delete phase", icon: <Trash2 size={16} aria-hidden="true" />,
        onClick: onDelete, disabled: deleteDisabled, destructive: true,
      }] : []),
    ]} />
  );
}

export function OverflowActionsMenu({ label, actions, alignBelow = false }: {
  label: string;
  actions: { name: string; icon: ReactNode; onClick: () => void; disabled?: boolean; destructive?: boolean }[];
  alignBelow?: boolean;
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
    <div className={alignBelow ? "overflow-actions overflow-actions-below" : "overflow-actions"} ref={container}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape" && open) {
          event.stopPropagation();
          dismiss();
        }
      }}>
      <button type="button" className="icon-button overflow-actions-trigger" ref={trigger}
        aria-label={label} aria-expanded={open} aria-controls={actionsId}
        onClick={() => setOpen((previous) => !previous)}>
        <Ellipsis size={20} aria-hidden="true" />
      </button>
      <div id={actionsId} className="overflow-actions-panel" hidden={!open} role="group" aria-label={label}>
        {actions.map(({ name, icon, onClick, disabled, destructive }) => (
          <button key={name} type="button" className={destructive ? "overflow-actions-delete" : undefined}
            disabled={disabled} onClick={() => run(onClick)}>
            {icon} {name}
          </button>
        ))}
      </div>
    </div>
  );
}
