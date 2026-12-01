"use client";

// Small form pieces shared by every Router settings sub-tab.

import type { ReactNode } from "react";
import { Info } from "lucide-react";

export function HelpIcon({ text, size = 13 }: { text: string; size?: number }) {
  return (
    <span title={text} className="text-[#a3a3a3]">
      <Info size={size} />
    </span>
  );
}

export function Card({ title, help, children }: { title: string; help?: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-[#e6e6e6] bg-white p-5">
      <h3 className="flex items-center gap-2 text-base font-bold text-[#1a1a1a]">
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
      <span className="flex items-center gap-1.5 text-sm font-semibold text-[#1a1a1a]">
        {label}
        {help && <HelpIcon text={help} />}
      </span>
      <div className="mt-1.5">{children}</div>
      {hint && !error && <p className="mt-1 text-xs text-[#737373]">{hint}</p>}
      {error && <p className="mt-1 text-xs font-semibold text-[#b91c1c]">{error}</p>}
    </div>
  );
}

export const inputClass =
  "w-full rounded-xl border border-[#d4d4d4] bg-white px-3 py-2.5 text-sm text-[#1a1a1a] outline-none focus:border-[#1a1a1a] disabled:bg-[#f7f7f7] disabled:text-[#737373]";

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
    <label className={`inline-flex items-center gap-2 text-sm font-semibold text-[#1a1a1a] ${disabled ? "opacity-60" : "cursor-pointer"}`}>
      <input type="checkbox" data-testid={testId} checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} className="h-4 w-4 accent-[#1a1a1a]" />
      {label}
      {help && <HelpIcon text={help} />}
    </label>
  );
}

export function Switch({ checked, onChange, label, testId }: { checked: boolean; onChange: (v: boolean) => void; label: string; testId?: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} data-testid={testId} onClick={() => onChange(!checked)} className="inline-flex items-center gap-3 text-sm font-semibold text-[#1a1a1a]">
      <span className={`relative h-6 w-11 rounded-full transition ${checked ? "bg-[#1a1a1a]" : "bg-[#d4d4d4]"}`}>
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition ${checked ? "left-[22px]" : "left-0.5"}`} />
      </span>
      {label}
    </button>
  );
}

export const Synced = ({ children }: { children: ReactNode }) => <span className="font-semibold text-[#15803d]">✓ {children}</span>;

export function Note({ tone = "info", children }: { tone?: "info" | "warn"; children: ReactNode }) {
  return (
    <p className={`rounded-xl border p-3 text-xs ${tone === "warn" ? "border-[#fde68a] bg-[#fffbeb] text-[#92400e]" : "border-[#bfdbfe] bg-[#eff6ff] text-[#1e40af]"}`}>{children}</p>
  );
}
