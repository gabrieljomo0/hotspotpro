"use client";

// A small "i" in a circle. Click it to read the explanation; click again, click elsewhere or press Esc to close.
// Keeps pages short: the explaining text is there when someone wants it, hidden when they don't.

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Info } from "lucide-react";

export function InfoTip({ children, label = "More information", align = "left", className = "" }: { children: ReactNode; label?: string; align?: "left" | "right"; className?: string }) {
  const [pos, setPos] = useState<{ top: number; left: number; width: number } | null>(null);
  const open = pos !== null;
  const ref = useRef<HTMLSpanElement>(null);
  const setOpen = (next: boolean | ((v: boolean) => boolean)) => {
    const want = typeof next === "function" ? next(open) : next;
    if (!want) return setPos(null);
    // Place the popup under the button, kept inside the screen (fixed, so dialogs and cards can't clip it).
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    const width = Math.min(288, window.innerWidth - 16);
    const preferred = align === "right" ? r.right - width : r.left;
    const left = Math.max(8, Math.min(preferred, window.innerWidth - width - 8));
    setPos({ top: r.bottom + 6, left, width });
  };

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const onMove = () => setPos(null);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", onMove);
    window.addEventListener("scroll", onMove, true);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onMove);
      window.removeEventListener("scroll", onMove, true);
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
      {pos && (
        <span
          role="tooltip"
          data-testid="info-tip-text"
          style={{ position: "fixed", top: pos.top, left: pos.left, width: pos.width }}
          className="z-[100] block rounded-xl border border-line bg-surface p-3 text-left text-xs font-normal leading-relaxed text-ink-2 shadow-xl"
        >
          {children}
        </span>
      )}
    </span>
  );
}
