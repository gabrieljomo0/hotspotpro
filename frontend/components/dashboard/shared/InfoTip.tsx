"use client";

// A small "i" in a circle. Click it to read the explanation; click again, click elsewhere or press Esc to close.
// Keeps pages short: the explaining text is there when someone wants it, hidden when they don't.

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Info } from "lucide-react";

export function InfoTip({ children, label = "More information", align = "left", className = "" }: { children: ReactNode; label?: string; align?: "left" | "right"; className?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <span ref={ref} className={`relative inline-flex align-middle ${className}`} onClick={(e) => e.stopPropagation()}>
      <button
        type="button"
        aria-label={label}
        aria-expanded={open}
        data-testid="info-tip"
        onClick={() => setOpen((v) => !v)}
        className={`inline-flex h-5 w-5 items-center justify-center rounded-full transition ${open ? "bg-ink text-surface" : "text-faint hover:bg-soft hover:text-ink"}`}
      >
        <Info size={14} />
      </button>
      {open && (
        <span
          role="tooltip"
          data-testid="info-tip-text"
          className={`absolute top-full z-50 mt-1.5 block w-72 max-w-[80vw] rounded-xl border border-line bg-surface p-3 text-left text-xs font-normal leading-relaxed text-ink-2 shadow-xl ${align === "right" ? "right-0" : "left-0"}`}
        >
          {children}
        </span>
      )}
    </span>
  );
}
