"use client";

// Lets the person pick the dashboard colours: white & yellow, white & blue, or dark.
// The choice is saved in this browser and applies to every dashboard screen.

import { Check } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { DASHBOARD_THEMES } from "@/components/dashboard/context/useUiPreferences";

export function ThemePicker({ compact = false, vertical = false }: { compact?: boolean; vertical?: boolean }) {
  const { theme, setTheme } = useDashboard();
  return (
    <div className={compact ? `flex items-center gap-1.5 ${vertical ? "flex-col" : ""}` : "flex flex-col gap-1.5"} role="radiogroup" aria-label="Dashboard theme">
      {DASHBOARD_THEMES.map((option) => {
        const active = option.id === theme;
        return (
          <button
            key={option.id}
            type="button"
            role="radio"
            aria-checked={active}
            title={option.label}
            onClick={() => setTheme(option.id)}
            className={
              compact
                ? `rounded-full p-0.5 ring-2 transition ${active ? "ring-focus" : "ring-transparent hover:ring-line-strong"}`
                : `flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-sm transition ${
                    active ? "bg-soft font-semibold text-ink" : "text-ink-2 hover:bg-soft"
                  }`
            }
          >
            <span
              aria-hidden="true"
              className="relative h-5 w-5 shrink-0 overflow-hidden rounded-full border border-line-strong"
              style={{ background: `linear-gradient(135deg, ${option.swatch[0]} 50%, ${option.swatch[1]} 50%)` }}
            />
            {!compact && <span className="flex-1">{option.label}</span>}
            {!compact && active && <Check size={15} className="text-ink" />}
          </button>
        );
      })}
    </div>
  );
}
