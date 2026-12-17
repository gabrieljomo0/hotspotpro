"use client";

// Revenue statistics for an agent's own sales (or their team's, if allowed):
// quick totals for today / this week / this month / all time, the revenue trend
// for the chosen period, and which packages earned the most.
// Built from the same sale records as the Sales table, so the numbers always agree.

import { sym } from "@/components/dashboard/shared/currency";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { saleTimeMs } from "@/components/dashboard/agents/agentLedger";
import { defaultPeriod, inPeriod, periodLabel, type PeriodKind, type RevenuePeriod } from "@/components/dashboard/agents/directory/revenuePeriod";

import { trendFor, type AgentSale } from "./salesData";

function money(value: number) {
  return value.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

const QUICK: Array<{ kind: PeriodKind; label: string }> = [
  { kind: "today", label: "Today" },
  { kind: "week", label: "This week" },
  { kind: "month", label: "This month" },
  { kind: "all", label: "All time" },
];

/** `compact`: only the trend and the packages (the home page; its figure cards already give the totals). */
export function AgentRevenueStats({ sales, period, error, compact = false }: { sales: AgentSale[]; period: RevenuePeriod; error: boolean; compact?: boolean }) {
  const quick = QUICK.map(({ kind, label }) => {
    const p = { ...defaultPeriod(), kind };
    const inside = sales.filter((s) => inPeriod(saleTimeMs(s.voucher), p));
    return { label, total: inside.reduce((sum, s) => sum + s.amount, 0), count: inside.length };
  });

  const inside = error ? [] : sales.filter((s) => inPeriod(saleTimeMs(s.voucher), period));
  const trend = error ? [] : trendFor(sales, period);
  const periodTotal = inside.reduce((sum, s) => sum + s.amount, 0);

  const byPackage = new Map<string, { total: number; count: number }>();
  for (const s of inside) {
    const row = byPackage.get(s.voucher.packageName) ?? { total: 0, count: 0 };
    row.total += s.amount;
    row.count += 1;
    byPackage.set(s.voucher.packageName, row);
  }
  const packages = [...byPackage.entries()].sort((a, b) => b[1].total - a[1].total);
  const best = packages[0]?.[1].total ?? 0;
  const average = inside.length ? periodTotal / inside.length : 0;

  return (
    <section data-testid="agent-revenue-stats" className={compact ? "mt-5" : "mb-5 space-y-3"}>
      {!compact && <h2 className="text-sm font-bold uppercase tracking-wide text-muted">Revenue statistics</h2>}

      {!compact && <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {quick.map((q) => (
          <div key={q.label} className="rounded-xl bg-surface p-4" data-testid="revenue-quick">
            <p className="text-xs font-semibold text-muted">{q.label}</p>
            <p className="mt-1 text-lg font-black text-ink">
              {sym()} {money(q.total)}
            </p>
            <p className="text-xs text-faint">
              {q.count} voucher{q.count === 1 ? "" : "s"}
            </p>
          </div>
        ))}
      </div>}

      <div className={compact ? "grid gap-5 lg:grid-cols-3" : "grid gap-3 lg:grid-cols-3"}>
        <div className={compact ? "rounded-2xl border border-line bg-surface p-5 shadow-[0_8px_24px_rgba(26,26,26,0.06)] lg:col-span-2" : "rounded-xl bg-surface p-4 lg:col-span-2"}>
          <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-sm font-bold text-ink">Revenue trend · {periodLabel(period)}</p>
            <p className="text-xs text-muted">
              Average sale: {sym()} {money(average)}
            </p>
          </div>
          {trend.length === 0 || periodTotal === 0 ? (
            <p className={`flex ${compact ? "h-24" : "h-48"} items-center justify-center text-sm text-faint`}>No sales in this period yet.</p>
          ) : (
            <div className="h-48">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={trend} margin={{ top: 4, right: 4, left: -16, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke="#f0f0f0" />
                  <XAxis dataKey="label" tick={{ fontSize: 10, fill: "var(--hp-muted)" }} tickLine={false} axisLine={false} interval="preserveStartEnd" />
                  <YAxis tick={{ fontSize: 10, fill: "var(--hp-muted)" }} tickLine={false} axisLine={false} allowDecimals={false} />
                  <Tooltip formatter={(v) => [`${sym()} ${money(Number(v))}`, "Revenue"]} cursor={{ fill: "var(--hp-soft)" }} />
                  <Bar dataKey="value" fill="var(--hp-chart)" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className={compact ? "rounded-2xl border border-line bg-surface p-5 shadow-[0_8px_24px_rgba(26,26,26,0.06)]" : "rounded-xl bg-surface p-4"}>
          <p className="mb-2 text-sm font-bold text-ink">Revenue by package</p>
          {packages.length === 0 ? (
            <p className="text-sm text-faint">No sales in this period yet.</p>
          ) : (
            <ul className="space-y-2.5" data-testid="revenue-by-package">
              {packages.slice(0, 6).map(([name, row]) => (
                <li key={name}>
                  <div className="flex items-baseline justify-between gap-2 text-xs">
                    <span className="truncate font-semibold text-ink-2">{name}</span>
                    <span className="shrink-0 font-bold text-ink">
                      {sym()} {money(row.total)} <span className="font-normal text-faint">· {row.count}</span>
                    </span>
                  </div>
                  <div className="mt-1 h-1.5 rounded-full bg-soft">
                    <div className="h-1.5 rounded-full bg-primary" style={{ width: `${best > 0 ? Math.max(4, (row.total / best) * 100) : 0}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
