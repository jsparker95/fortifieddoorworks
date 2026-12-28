"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Info } from "lucide-react";

function tooltipPosition(button: HTMLButtonElement) {
  const { right, bottom } = button.getBoundingClientRect();
  const width = Math.min(225, window.innerWidth * 0.7);
  // The header scrolls horizontally. Keep the explanation inside the viewport.
  const left = Math.max(16, Math.min(right - width, window.innerWidth - width - 16));
  return { top: bottom, left, width };
}

export function HardwareVeHelp() {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const [position, setPosition] = useState<ReturnType<typeof tooltipPosition> | null>(null);
  const open = position !== null;

  function show() {
    if (trigger.current) setPosition(tooltipPosition(trigger.current));
  }

  useEffect(() => {
    if (!open) return;
    const dismiss = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPosition(null);
    };
    const reposition = () => {
      if (trigger.current) setPosition(tooltipPosition(trigger.current));
    };
    document.addEventListener("keydown", dismiss);
    window.addEventListener("scroll", reposition, true);
    window.addEventListener("resize", reposition);
    return () => {
      document.removeEventListener("keydown", dismiss);
      window.removeEventListener("scroll", reposition, true);
      window.removeEventListener("resize", reposition);
    };
  }, [open]);

  return (
    <span className="hardware-column-help" onMouseEnter={show} onMouseLeave={() => setPosition(null)}>
      <button ref={trigger} type="button" aria-label="About VE Selected" aria-describedby={id}
        onFocus={show} onBlur={() => setPosition(null)}
        onClick={(event) => { event.currentTarget.focus(); show(); }}>
        <Info size={14} aria-hidden="true" />
      </button>
      <span id={id} role="tooltip" className="hardware-column-tooltip" hidden={!open} style={position ?? undefined}>
        Check VE Selected to use the alternate brand and component for takeoff.
      </span>
    </span>
  );
}
