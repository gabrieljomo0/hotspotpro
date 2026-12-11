"use client";

// Revenue Settings as a pop-up on top of the Revenue page (not a page of its own).

import { sym } from "@/components/dashboard/shared/currency";
import Link from "next/link";
import { useEffect } from "react";
import { Settings2, AlertTriangle, Target, Gift, Percent, X, Clock } from "lucide-react";
import { WEEKDAY_NAMES, formatDayStart, revenueDay } from "@/components/dashboard/shared/revenueDay";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";

export function RevenueSettingsModal({ onClose }: { onClose: () => void }) {
  const { revenueSettings, updateRevenueSettings, saveRevenueSettings } = useDashboard();

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      data-testid="revenue-settings-modal"
      role="dialog"
      aria-modal="true"
      aria-label="Revenue Settings"
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-4 print:hidden"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section className="my-8 w-full max-w-xl rounded-2xl bg-soft p-5 shadow-xl">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-xl font-bold text-ink">
              <Settings2 className="text-ink" size={22} />
              Revenue Settings
            </h2>
            <p className="mt-1 text-xs text-muted">
              What the Revenue page opens showing, what it flags, and what counts toward the numbers.
            </p>
          </div>
          <button
            type="button"
            data-testid="revenue-settings-close"
            aria-label="Close"
            onClick={onClose}
            className="rounded-lg p-1.5 text-muted hover:bg-surface"
          >
            <X size={18} />
          </button>
        </div>

        <div className="space-y-5">
        <article className="rounded-2xl border border-line bg-surface p-6 shadow-[0_8px_24px_rgba(26,26,26,0.06)]" data-testid="revenue-day-settings">
          <p className="mb-1 flex items-center gap-2 text-sm font-bold text-ink">
            <Clock size={15} /> Revenue Day
          </p>
          <p className="mb-4 text-xs text-muted">
            When each day&apos;s revenue starts counting. Each day runs from this time to the same time the next day
            (now {formatDayStart(revenueDay())} to {formatDayStart(revenueDay())}). Today, This Week, charts and history all use it.
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold text-ink-2">Day starts at</span>
              <input
                type="time"
                value={revenueSettings.dayStartsAt ?? "00:00"}
                onChange={(event) => updateRevenueSettings({ dayStartsAt: event.target.value || "00:00" })}
                className="h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-focus"
              />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold text-ink-2">Week starts on</span>
              <select
                value={revenueSettings.weekStartsOn ?? 1}
                onChange={(event) => updateRevenueSettings({ weekStartsOn: Number(event.target.value) })}
                className="h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-focus"
              >
                {WEEKDAY_NAMES.map((day, index) => (
                  <option key={day} value={index}>
                    {day}
                  </option>
                ))}
              </select>
            </label>
            <label className="block sm:col-span-2">
              <span className="mb-1.5 block text-xs font-semibold text-ink-2">Week ends on</span>
              <select
                value={((revenueSettings.weekStartsOn ?? 1) + 6) % 7}
                onChange={(event) => updateRevenueSettings({ weekStartsOn: (Number(event.target.value) + 1) % 7 })}
                className="h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-focus"
                data-testid="week-ends-on"
              >
                {WEEKDAY_NAMES.map((day, index) => (
                  <option key={day} value={index}>
                    {day}
                  </option>
                ))}
              </select>
              <span className="mt-1 block text-[11px] text-muted">
                A week is always 7 days: {WEEKDAY_NAMES[revenueSettings.weekStartsOn ?? 1]} to {WEEKDAY_NAMES[((revenueSettings.weekStartsOn ?? 1) + 6) % 7]}. Used for This week, Last week and weekly figures everywhere: revenue, transactions, agents, router data usage and reports.
              </span>
            </label>
          </div>
          {((revenueSettings.dayStartsAt ?? "00:00") !== "00:00" || (revenueSettings.weekStartsOn ?? 1) !== 1) && (
            <button
              type="button"
              onClick={() => updateRevenueSettings({ dayStartsAt: "00:00", weekStartsOn: 1 })}
              className="mt-3 text-xs font-semibold text-ink underline"
            >
              Back to the default (12:00 AM to 12:00 AM, week from Monday)
            </button>
          )}
        </article>

        <article className="rounded-2xl border border-line bg-surface p-6 shadow-[0_8px_24px_rgba(26,26,26,0.06)]">
          <p className="mb-1 text-sm font-bold text-ink">Default View</p>
          <p className="mb-4 text-xs text-muted">Which timeframe the Revenue page opens showing.</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {(["Today", "Daily", "Monthly", "Yearly"] as const).map((tf) => (
              <button
                key={tf}
                type="button"
                onClick={() => updateRevenueSettings({ defaultTimeframe: tf })}
                className={`rounded-xl border-2 px-3 py-2.5 text-sm font-bold transition ${
                  revenueSettings.defaultTimeframe === tf
                    ? "border-focus bg-soft text-ink"
                    : "border-line bg-surface text-ink-2 hover:bg-surface"
                }`}
              >
                {tf}
              </button>
            ))}
          </div>
        </article>

        <article className="rounded-2xl border-2 border-amber-200 bg-surface p-6">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-500 text-white">
                <AlertTriangle size={16} />
              </span>
              <div>
                <p className="text-sm font-bold text-ink">Low Revenue Alert</p>
                <p className="text-xs text-muted">Flag a day whose revenue falls below a threshold.</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => updateRevenueSettings({ lowRevenueAlertEnabled: !revenueSettings.lowRevenueAlertEnabled })}
              className={`relative h-6 w-11 shrink-0 rounded-full transition ${
                revenueSettings.lowRevenueAlertEnabled ? "bg-amber-500" : "bg-line"
              }`}
            >
              <span
                className={`absolute top-0.5 h-5 w-5 rounded-full bg-surface shadow transition-transform ${
                  revenueSettings.lowRevenueAlertEnabled ? "translate-x-5" : "translate-x-0.5"
                }`}
              />
            </button>
          </div>
          {revenueSettings.lowRevenueAlertEnabled && (
            <label className="block max-w-xs">
              <span className="mb-1.5 block text-xs font-semibold text-ink-2">Alert below ({sym()})</span>
              <input
                type="number"
                min={0}
                value={revenueSettings.lowRevenueAlertThreshold}
                onChange={(event) => updateRevenueSettings({ lowRevenueAlertThreshold: Number(event.target.value) })}
                className="h-11 w-full rounded-xl border border-amber-300 bg-surface px-3 text-sm outline-none focus:border-amber-500"
              />
            </label>
          )}
        </article>

        <article className="rounded-2xl border-2 border-emerald-200 bg-surface p-6">
          <div className="mb-4 flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-500 text-white">
              <Target size={16} />
            </span>
            <div>
              <p className="text-sm font-bold text-ink">Monthly Revenue Goal</p>
              <p className="text-xs text-muted">Used to show progress toward a target on the Revenue page.</p>
            </div>
          </div>
          <label className="block max-w-xs">
            <span className="mb-1.5 block text-xs font-semibold text-ink-2">Goal ({sym()} / month)</span>
            <input
              type="number"
              min={0}
              value={revenueSettings.monthlyRevenueGoal}
              onChange={(event) => updateRevenueSettings({ monthlyRevenueGoal: Number(event.target.value) })}
              className="h-11 w-full rounded-xl border border-emerald-300 bg-surface px-3 text-sm outline-none focus:border-emerald-500"
            />
          </label>
        </article>

        <article className="flex items-center justify-between gap-3 rounded-2xl border-2 border-blue-200 bg-surface p-6">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-500 text-white">
              <Gift size={16} />
            </span>
            <div>
              <p className="text-sm font-bold text-ink">Include Giveaways in Reports</p>
              <p className="text-xs text-muted">
                Count giveaway vouchers toward "Vouchers Sold" and revenue totals.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => updateRevenueSettings({ includeGiveawaysInReports: !revenueSettings.includeGiveawaysInReports })}
            className={`relative h-6 w-11 shrink-0 rounded-full transition ${
              revenueSettings.includeGiveawaysInReports ? "bg-blue-500" : "bg-line"
            }`}
          >
            <span
              className={`absolute top-0.5 h-5 w-5 rounded-full bg-surface shadow transition-transform ${
                revenueSettings.includeGiveawaysInReports ? "translate-x-5" : "translate-x-0.5"
              }`}
            />
          </button>
        </article>

        <Link
          href="/dashboards/settings"
          onClick={onClose}
          className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-6 shadow-[0_8px_24px_rgba(26,26,26,0.06)] hover:bg-surface"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-on-primary">
            <Percent size={16} />
          </span>
          <div>
            <p className="text-sm font-bold text-ink">Commission Settings</p>
            <p className="text-xs text-muted">Manage agent commission rates on General Settings →</p>
          </div>
        </Link>

        <button
          type="button"
          data-testid="revenue-settings-save"
          onClick={() => {
            saveRevenueSettings();
            onClose();
          }}
          className="rounded-xl bg-emerald-600 px-6 py-3 text-sm font-bold text-white  hover:bg-emerald-700"
        >
          Save Revenue Settings
        </button>
      </div>
    
      </section>
    </div>
  );
}
