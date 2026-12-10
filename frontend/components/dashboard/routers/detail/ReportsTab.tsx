"use client";

// This router's Reports tab: real numbers only, from what the router reports
// (see the Data Usage tab): data used today / this week / this month, sessions,
// average session length, busiest hours of the day and usage by package.
// Sales for this router live on the Vouchers page (linked at the top).
import { useMemo } from "react";
import Link from "next/link";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { useRouterUsage } from "./useRouterUsage";
import { fmtBytes, fmtDuration, peakHours, periodTotals } from "./routerUsageMath";

export function ReportsTab({ routerIp }: { routerIp: string }) {
  const { data } = useRouterUsage(routerIp, 15000);
  const totals = useMemo(() => periodTotals(data?.hours ?? [], data?.now ?? 0), [data]);

  // Data by hour of the day over the last 7 days (local time).
  const peaks = useMemo(() => peakHours(data?.hours ?? [], data?.now ?? 0), [data]);
  const packages = useMemo(() => [...(data?.byPackage ?? [])].sort((a, b) => b.down + b.up - (a.down + a.up)).slice(0, 6), [data]);
  const topPackage = packages[0] ? packages[0].down + packages[0].up : 0;

  const stats: Array<[string, string, string]> = [
    ["Data today", fmtBytes(totals.today.total), `${totals.today.starts} sessions`],
    ["Data this week", fmtBytes(totals.week.total), `${totals.week.starts} sessions`],
    ["Data this month", fmtBytes(totals.month.total), `${totals.month.starts} sessions`],
    ["Average session", data?.avgSessionSeconds ? fmtDuration(data.avgSessionSeconds) : "—", `${data?.sessions30d ?? 0} sessions in 30 days`],
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-surface px-4 py-2.5 text-sm">
        <span className="font-semibold text-ink">Sales for this router</span>
        <InfoTip>Vouchers sold on this router and its site, with totals, are on the Vouchers page.</InfoTip>
        <Link href={`/dashboards/vouchers?router=${encodeURIComponent(routerIp)}`} className="ml-auto text-xs font-bold text-ink hover:underline">
          Open vouchers →
        </Link>
      </div>

      <div data-testid="reports-stats" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map(([label, value, sub]) => (
          <div key={label} className="rounded-2xl border border-line bg-surface p-4">
            <p className="text-xs text-muted">{label}</p>
            <p className="mt-1 text-2xl font-black text-ink">{value}</p>
            <p className="mt-0.5 text-xs text-muted">{sub}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <article className="rounded-2xl border border-line bg-surface p-5">
          <h3 className="mb-4 flex items-center gap-1.5 text-sm font-bold text-ink">
            Busiest hours
            <InfoTip>Data used by hour of the day over the last 7 days, in your local time.</InfoTip>
          </h3>
          <div className="h-[220px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={peaks} margin={{ top: 4, right: 4, left: -18, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke="var(--hp-line)" strokeDasharray="3 3" />
                <XAxis dataKey="label" tick={{ fontSize: 10, fill: "var(--hp-muted)" }} interval={3} />
                <YAxis tick={{ fontSize: 10, fill: "var(--hp-muted)" }} tickFormatter={(v: number) => fmtBytes(v)} width={64} />
                <Tooltip formatter={(v) => fmtBytes(Number(v))} />
                <Bar dataKey="bytes" name="Data" fill="var(--hp-chart)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </article>

        <article className="rounded-2xl border border-line bg-surface p-5">
          <h3 className="mb-4 flex items-center gap-1.5 text-sm font-bold text-ink">
            Usage by package
            <InfoTip>Data used per package over the last 30 days.</InfoTip>
          </h3>
          {packages.length === 0 ? (
            <p className="py-10 text-center text-sm text-faint">No sessions yet.</p>
          ) : (
            <ul className="space-y-3">
              {packages.map((p) => {
                const bytes = p.down + p.up;
                return (
                  <li key={p.name}>
                    <div className="flex items-baseline justify-between gap-2 text-sm">
                      <span className="truncate font-semibold text-ink">{p.name}</span>
                      <span className="shrink-0 text-xs text-muted">
                        {fmtBytes(bytes)} · {p.sessions} sessions
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-soft">
                      <div className="h-full rounded-full transition-[width] duration-700" style={{ width: `${topPackage ? (100 * bytes) / topPackage : 0}%`, background: "var(--hp-chart)" }} />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </article>
      </div>
    </div>
  );
}
