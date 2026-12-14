"use client";

import { useState } from "react";
import {
  Gift,
  Package,
  Router as RouterIcon,
  Users,
  UserCog,
  Settings,
  Trash2,
} from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { PeriodPicker, newPeriod, parseWhen, selBounds, selLabel, within, type PeriodSel } from "@/components/dashboard/routers/detail/PeriodPicker";
import type { ActivityLogEntry } from "@/components/dashboard/shared/types";
import { askConfirm } from "@/components/dashboard/shared/askConfirm";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";

const CATEGORY_ICON: Record<ActivityLogEntry["category"], typeof Gift> = {
  Voucher: Gift,
  Package: Package,
  Router: RouterIcon,
  Agent: UserCog,
  User: Users,
  Settings: Settings,
};

const CATEGORY_COLOR: Record<string, string> = {
  Voucher: "bg-blue-100 text-blue-700",
  Package: "bg-violet-100 text-violet-700",
  Router: "bg-sky-100 text-sky-700",
  Agent: "bg-amber-100 text-amber-700",
  User: "bg-emerald-100 text-emerald-700",
  Settings: "bg-slate-200 text-slate-700",
};

export default function HistoryPage() {
  const { activityLog, clearHistory } = useDashboard();
  const [filter, setFilter] = useState("All");
  // Which period to show (all time to start, so nothing seems missing).
  const [period, setPeriod] = useState<PeriodSel>(() => newPeriod("all"));
  const [nowMs] = useState(() => Date.now());
  const range = selBounds(period, nowMs, 0);

  const categories = ["All", "Voucher", "Package", "Router", "Agent", "User", "Settings"];

  const filteredLog = activityLog
    .filter((entry) => filter === "All" || entry.category === filter)
    .filter((entry) => within(parseWhen(entry.timestamp), range.start, range.end, period.id === "all"));

  async function clearAll() {
    if (await askConfirm("Clear the whole activity log? This can't be undone.")) clearHistory();
  }

  return (
    <section className="w-full">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-3xl font-bold tracking-tight md:text-4xl">
            Activity logs
            <InfoTip label="About the activity log">
              What was done in this dashboard: vouchers made, packages and routers changed, agents added or switched off, settings saved. Who signed
              in, and from where, is under Settings → Security → Recent sign-ins.
            </InfoTip>
          </h2>
          <p className="mt-1 text-sm text-muted">Everything done in this dashboard, newest first.</p>
        </div>
        <button
          type="button"
          onClick={clearAll}
          disabled={activityLog.length === 0}
          className="inline-flex h-10 items-center gap-2 rounded-xl border border-line bg-surface px-4 text-sm font-bold text-red-600 hover:bg-red-50 disabled:opacity-40"
        >
          <Trash2 size={16} /> Clear log
        </button>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        {categories.map((category) => {
          const n = category === "All" ? activityLog.length : activityLog.filter((e) => e.category === category).length;
          return (
            <button
              type="button"
              key={category}
              onClick={() => setFilter(category)}
              className={`rounded-full border px-3.5 py-1.5 text-sm font-semibold transition ${
                filter === category ? "border-primary bg-soft text-ink" : "border-line bg-surface text-ink-2 hover:bg-soft"
              }`}
            >
              {category} <span className="text-xs font-normal text-muted">{n}</span>
            </button>
          );
        })}
        <div className="ml-auto">
          <PeriodPicker value={period} onChange={setPeriod} nowMs={nowMs} align="end" testId="activity-logs-period" />
        </div>
      </div>
      {period.id !== "all" && (
        <p className="mb-2 text-xs font-semibold text-ink" data-testid="activity-logs-label">
          {selLabel(period, nowMs)} · {filteredLog.length} entr{filteredLog.length === 1 ? "y" : "ies"}
        </p>
      )}

      <article className="overflow-hidden rounded-2xl border border-line bg-surface shadow-sm">
        {filteredLog.length === 0 ? (
          <div className="px-5 py-14 text-center text-sm text-muted">
            {activityLog.length === 0 ? "Nothing recorded yet. What you do across the dashboard shows up here." : "Nothing recorded for this filter."}
          </div>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="bg-soft-2 text-xs font-semibold uppercase tracking-wide text-muted">
              <tr>
                <th className="w-40 px-5 py-3">Type</th>
                <th className="px-5 py-3">What happened</th>
                <th className="w-48 px-5 py-3 text-right">When</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {filteredLog.map((entry: ActivityLogEntry) => {
                const Icon = CATEGORY_ICON[entry.category] ?? Settings;
                return (
                  <tr key={entry.id}>
                    <td className="px-5 py-3">
                      <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold ${CATEGORY_COLOR[entry.category] ?? CATEGORY_COLOR.Settings}`}>
                        <Icon size={13} /> {entry.category}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-ink-2">{entry.message}</td>
                    <td className="whitespace-nowrap px-5 py-3 text-right text-xs text-muted">{entry.timestamp}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </article>
    </section>
  );
}
