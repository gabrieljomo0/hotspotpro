"use client";

// A small "Actions" button that opens a list of actions (instead of a row of buttons).

import { useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";

export type MenuAction = { label: string; icon?: React.ReactNode; onClick: () => void; danger?: boolean; testId?: string };

export function ActionsMenu({ label = "Actions", actions, testId }: { label?: string; actions: MenuAction[]; testId?: string }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);
  return (
    <div ref={box} className="relative inline-block">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line bg-surface px-3.5 text-sm font-semibold text-ink-2 hover:bg-soft"
        data-testid={testId}
      >
        {label} <ChevronDown size={14} className={open ? "rotate-180 transition" : "transition"} />
      </button>
      {open && (
        <div role="menu" className="absolute left-0 z-30 mt-1 min-w-[220px] overflow-hidden rounded-xl border border-line bg-surface py-1 shadow-lg">
          {actions.map((a) => (
            <button
              key={a.label}
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                a.onClick();
              }}
              className={`flex w-full items-center gap-2 px-3.5 py-2 text-left text-sm hover:bg-soft ${a.danger ? "text-red-700" : "text-ink-2"}`}
              data-testid={a.testId}
            >
              {a.icon}
              {a.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
