"use client";

// Small form pieces shared by every Router settings sub-tab.

import type { ReactNode } from "react";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";

// The small (i): click it to read the explanation.
export function HelpIcon({ text }: { text: string; size?: number }) {
  return <InfoTip>{text}</InfoTip>;
}

export function Card({ title, help, children }: { title: string; help?: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-line bg-surface p-5">
      <h3 className="flex items-center gap-2 text-base font-bold text-ink">
        {title}
        {help && <HelpIcon text={help} size={14} />}
      </h3>
      <div className="mt-4 space-y-4">{children}</div>
    </section>
  );
}

export function Field({ label, help, error, hint, children }: { label: string; help?: string; error?: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="block">
      <span className="flex items-center gap-1.5 text-sm font-semibold text-ink">
        {label}
        {help && <HelpIcon text={help} />}
      </span>
      <div className="mt-1.5">{children}</div>
      {hint && !error && <p className="mt-1 text-xs text-muted">{hint}</p>}
      {error && <p className="mt-1 text-xs font-semibold text-[#b91c1c]">{error}</p>}
    </div>
  );
}

export const inputClass =
  "w-full rounded-xl border border-line-strong bg-surface px-3 py-2.5 text-sm text-ink outline-none focus:border-focus disabled:bg-soft-2 disabled:text-muted";

export function Text({
  value,
  onChange,
  placeholder,
  disabled,
  testId,
  type = "text",
}: {
  value: string;
  onChange?: (v: string) => void;
  placeholder?: string;
  disabled?: boolean;
  testId?: string;
  type?: string;
}) {
  return (
    <input
      type={type}
      value={value}
      data-testid={testId}
      disabled={disabled}
      readOnly={!onChange}
      placeholder={placeholder}
      onChange={(e) => onChange?.(e.target.value)}
      className={inputClass}
    />
  );
}

export function Select({ value, onChange, options, testId }: { value: string; onChange: (v: string) => void; options: { value: string; label: string }[]; testId?: string }) {
  return (
    <select data-testid={testId} value={value} onChange={(e) => onChange(e.target.value)} className={inputClass}>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

export function Tick({ checked, onChange, label, help, disabled, testId }: { checked: boolean; onChange: (v: boolean) => void; label: string; help?: string; disabled?: boolean; testId?: string }) {
  return (
    <label className={`inline-flex items-center gap-2 text-sm font-semibold text-ink ${disabled ? "opacity-60" : "cursor-pointer"}`}>
      <input type="checkbox" data-testid={testId} checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} className="h-4 w-4 accent-focus" />
      {label}
      {help && <HelpIcon text={help} />}
    </label>
  );
}

export function Switch({ checked, onChange, label, testId }: { checked: boolean; onChange: (v: boolean) => void; label: string; testId?: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} data-testid={testId} onClick={() => onChange(!checked)} className="inline-flex items-center gap-3 text-sm font-semibold text-ink">
      <span className={`relative h-6 w-11 rounded-full transition ${checked ? "bg-primary" : "bg-line-strong"}`}>
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-surface shadow transition ${checked ? "left-[22px]" : "left-0.5"}`} />
      </span>
      {label}
    </button>
  );
}

export const Synced = ({ children }: { children: ReactNode }) => <span className="font-semibold text-[#15803d]">✓ {children}</span>;

export function Note({ tone = "info", children }: { tone?: "info" | "warn"; children: ReactNode }) {
  return (
    <p className={`rounded-xl border p-3 text-xs ${tone === "warn" ? "border-[#fde68a] bg-[#fffbeb] text-[#92400e]" : "border-tint-line bg-tint text-link"}`}>{children}</p>
  );
}
