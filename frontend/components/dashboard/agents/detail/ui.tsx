"use client";

// The few pieces the agent page's tabs are built from, so every tab looks the same:
// a card with a title, rows with the control on the right, a switch, a choice, and a save bar.

import type { ComponentType, ReactNode } from "react";
import { InfoTip } from "../../shared/InfoTip";

export function Panel({ title, note, info, accent, icon: Icon, action, children, className = "", testId }: { title: string; note?: ReactNode; /** Longer explanation, behind an (i). */ info?: ReactNode; /** Colour of the top edge. */ accent?: string; /** Small icon before the title, so sections are easy to tell apart. */ icon?: ComponentType<{ size?: number; className?: string }>; action?: ReactNode; children: ReactNode; className?: string; testId?: string }) {
  return (
    <section className={`rounded-2xl border border-line bg-surface ${className}`} style={accent ? { borderTop: `4px solid ${accent}` } : undefined} data-testid={testId}>
      <header className="flex flex-wrap items-start justify-between gap-2 border-b border-line-soft px-5 py-3.5">
        <div className="flex min-w-0 items-start gap-3">
          {Icon && (
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-soft text-ink-2">
              <Icon size={16} />
            </span>
          )}
          <div className="min-w-0">
          <h3 className="flex items-center gap-1.5 text-sm font-bold text-ink">
            {title}
            {info && <InfoTip label={`About ${title}`}>{info}</InfoTip>}
          </h3>
          {note && <p className="mt-0.5 text-xs text-muted">{note}</p>}
          </div>
        </div>
        {action}
      </header>
      <div className="px-5 py-1">{children}</div>
    </section>
  );
}

export function Row({ label, help, sub, children, testId }: { label: ReactNode; help?: ReactNode; sub?: ReactNode; children?: ReactNode; testId?: string }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-line-soft py-3 last:border-0" data-testid={testId}>
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1.5 text-sm font-semibold text-ink">
          {label}
          {help && <InfoTip label={typeof label === "string" ? label : "More"}>{help}</InfoTip>}
        </p>
        {sub && <p className="mt-0.5 text-xs text-muted">{sub}</p>}
      </div>
      {children}
    </div>
  );
}

export function Toggle({ on, onChange, label, disabled, testId }: { on: boolean; onChange: (next: boolean) => void; label: string; disabled?: boolean; testId?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      data-testid={testId}
      onClick={() => onChange(!on)}
      className="relative h-6 w-11 shrink-0 rounded-full transition disabled:cursor-not-allowed disabled:opacity-50"
      style={{ background: on ? "#10b981" : "var(--hp-line-strong, #d4d4d4)" }}
    >
      <span className={`absolute left-0 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${on ? "translate-x-[22px]" : "translate-x-0.5"}`} />
    </button>
  );
}

export function Choice<T extends string>({ value, options, onChange, label, testId }: { value: T; options: readonly (readonly [T, string])[]; onChange: (next: T) => void; label: string; testId?: string }) {
  return (
    <div className="inline-flex flex-wrap rounded-lg bg-soft p-1" role="radiogroup" aria-label={label} data-testid={testId}>
      {options.map(([v, text]) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={value === v}
          data-testid={testId ? `${testId}-${v}` : undefined}
          onClick={() => onChange(v)}
          className={`rounded-md px-3 py-1.5 text-xs font-semibold ${value === v ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink"}`}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

export function Stat({ label, value, note }: { label: string; value: ReactNode; note?: ReactNode }) {
  return (
    <div className="rounded-xl border border-line bg-surface p-4">
      <p className="text-xs text-muted">{label}</p>
      <p className="text-xl font-black text-ink">{value}</p>
      {note && <p className="text-xs text-muted">{note}</p>}
    </div>
  );
}

/** Stays at the bottom of the screen while there are unsaved changes. */
export function SaveBar({ dirty, onSave, onCancel, saveLabel = "Save", disabled, extra }: { dirty: boolean; onSave: () => void; onCancel: () => void; saveLabel?: string; disabled?: boolean; extra?: ReactNode }) {
  return (
    <div className={`sticky bottom-3 z-10 mt-4 flex flex-wrap items-center justify-end gap-2 rounded-2xl border px-4 py-3 ${dirty ? "border-amber-300 bg-surface shadow-lg" : "border-line bg-surface"}`} data-testid="save-bar">
      <span className={`mr-auto text-sm ${dirty ? "font-semibold text-amber-700" : "text-muted"}`}>{dirty ? "You have unsaved changes." : "Everything is saved."}</span>
      {extra}
      {dirty && (
        <button type="button" onClick={onCancel} className="rounded-xl border border-line-strong px-4 py-2 text-sm font-semibold text-ink-2 hover:bg-soft">
          Cancel
        </button>
      )}
      <button type="button" onClick={onSave} disabled={!dirty || disabled} data-testid="save-bar-save" className="rounded-xl bg-primary px-5 py-2 text-sm font-bold text-on-primary hover:bg-primary-hover disabled:opacity-40">
        {saveLabel}
      </button>
    </div>
  );
}
