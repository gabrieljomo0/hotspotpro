"use client";

import { useState, type FormEvent } from "react";
import { Percent } from "lucide-react";

import { useDashboard } from "../context/DashboardContext";
import { InfoTip } from "../shared/InfoTip";

export function CommissionSettingsPanel() {
  const { commissionSettings, updateCommissionSettings } = useDashboard();
  const [form, setForm] = useState(commissionSettings);

  function handleToggle() {
    const nextEnabled = !form.enabled;
    setForm({ ...form, enabled: nextEnabled });
    updateCommissionSettings({ enabled: nextEnabled });
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    updateCommissionSettings(form);
  }

  return (
    <article data-testid="commission-settings" className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-line bg-surface p-5">
      <div className="flex items-center gap-3">
        <Percent size={18} className="text-muted" />
        <h3 className="flex items-center gap-1.5 text-base font-bold text-ink">
          Expected commission on reports
          <InfoTip label="About expected commission">
            Adds an “Expected commission” column, at this rate, to the agent tables on Revenue and Analytics. Each agent&apos;s real commission rate is set on
            their own page (Commission tab); this does not change what any agent earns.
          </InfoTip>
        </h3>
      </div>
      <form onSubmit={handleSubmit} className="flex items-center gap-3">
        <label className="flex items-center gap-2 text-sm font-semibold text-ink-2">
          Rate
          <input
            type="number"
            min={0}
            max={100}
            value={form.ratePercent}
            onChange={(event) => setForm({ ...form, ratePercent: Number(event.target.value) })}
            className="h-9 w-20 rounded-lg border border-line bg-surface px-2 text-sm outline-none focus:border-focus"
          />
          %
        </label>
        <button type="submit" className="h-9 rounded-lg bg-primary px-4 text-sm font-bold text-on-primary hover:bg-primary-hover">
          Save
        </button>
        <button
          type="button"
          onClick={handleToggle}
          className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${form.enabled ? "bg-emerald-500" : "bg-line"}`}
          aria-pressed={form.enabled}
          aria-label="Show expected commission"
        >
          <span className={`absolute left-0 top-1 h-5 w-5 rounded-full bg-surface shadow transition-transform ${form.enabled ? "translate-x-6" : "translate-x-1"}`} />
        </button>
      </form>
    </article>
  );
}
