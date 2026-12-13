"use client";

// The Revenue page's trend: a bar per hour (one day), per day (up to ~2 months) or per month, with the
// best bar picked out and the numbers that matter around it: total, change on the period before, best
// time, average, number of sales, average sale, busiest hour and weekday, top package and top agent.

import { Bar, BarChart, CartesianGrid, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ArrowDownRight, ArrowUpRight, Award, CalendarDays, Clock, Package as PackageIcon, Receipt, ShoppingCart, TrendingUp, UserRound } from "lucide-react";

import { sym } from "@/components/dashboard/shared/currency";
import { RevenueFilter } from "@/components/dashboard/agents/directory/RevenueFilter";
import { inPeriod, periodWindow, type RevenuePeriod } from "@/components/dashboard/agents/directory/revenuePeriod";
import { saleTimeMs } from "@/components/dashboard/agents/agentLedger";
import { trendWithUnit, type AgentSale, type TrendPoint } from "@/components/agent-portal/salesData";
import { WEEKDAY_NAMES, dayStartMinutes, revenueDate } from "@/components/dashboard/shared/revenueDay";

const BAR = "#93c5fd";
const BEST = "#1d4ed8";

const money = (v: number) => `${sym()} ${(Math.round(v * 100) / 100).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;

function hourName(hour: number) {
  const h = hour % 12 === 0 ? 12 : hour % 12;
  const next = (hour + 1) % 24;
  const n = next % 12 === 0 ? 12 : next % 12;
  return `${h}${hour >= 12 ? "PM" : "AM"} – ${n}${next >= 12 ? "PM" : "AM"}`;
}

function bucketName(point: TrendPoint, unit: "hour" | "day" | "month") {
  const d = new Date(point.startMs);
  if (unit === "hour") return hourName(d.getHours());
  if (unit === "day") return d.toLocaleDateString("en-GB", { weekday: "short", day: "2-digit", month: "short", year: "numeric" });
  return d.toLocaleDateString("en-GB", { month: "long", year: "numeric" });
}

function topBy(sales: AgentSale[], keyOf: (s: AgentSale) => string) {
  const totals = new Map<string, { revenue: number; count: number }>();
  for (const s of sales) {
    const key = keyOf(s);
    const row = totals.get(key) ?? { revenue: 0, count: 0 };
    row.revenue += s.amount;
    row.count += 1;
    totals.set(key, row);
  }
  let best: { key: string; revenue: number; count: number } | null = null;
  for (const [key, row] of totals) if (!best || row.revenue > best.revenue) best = { key, ...row };
  return best;
}

export function RevenueTrend({
  sales,
  period,
  onPeriodChange,
  agentName,
}: {
  /** Paid sales already narrowed by the page's site / router / agent filter. */
  sales: AgentSale[];
  period: RevenuePeriod;
  /** Leave out when the page has one date picker of its own at the top. */
  onPeriodChange?: (next: RevenuePeriod) => void;
  agentName: (id: string) => string;
}) {
  const now = new Date();
  const inside = sales.filter((s) => inPeriod(saleTimeMs(s.voucher), period, now));
  const total = inside.reduce((sum, s) => sum + s.amount, 0);
  const { unit, points } = trendWithUnit(sales, period, now);
  const unitWord = unit === "hour" ? "hour" : unit === "day" ? "day" : "month";

  // The best bar, and the average over bars that have already started (future days don't drag it down).
  const best = points.reduce<TrendPoint | null>((top, p) => (p.value > 0 && (!top || p.value > top.value) ? p : top), null);
  const started = points.filter((p) => p.startMs <= now.getTime());
  const average = started.length ? total / started.length : 0;
  const activeBars = points.filter((p) => p.count > 0).length;

  // The same length of time just before, to compare with.
  const window = periodWindow(period, now);
  let previous: number | null = null;
  if (window?.startMs != null && window.endMs != null) {
    const length = window.endMs - window.startMs;
    const from = window.startMs - length;
    previous = sales.reduce((sum, s) => {
      const t = saleTimeMs(s.voucher);
      return t >= from && t < window.startMs! ? sum + s.amount : sum;
    }, 0);
  }
  const change = previous === null ? null : previous === 0 ? (total > 0 ? Infinity : 0) : ((total - previous) / previous) * 100;

  // When people buy: busiest hour of the day and busiest weekday across the whole period.
  const startHour = Math.floor(dayStartMinutes() / 60);
  const peakHour = topBy(inside, (s) => String(new Date(saleTimeMs(s.voucher)).getHours()));
  const peakWeekday = unit === "hour" ? null : topBy(inside, (s) => String(revenueDate(saleTimeMs(s.voucher)).getDay()));
  const topPackage = topBy(inside, (s) => s.voucher.packageName || "Unknown package");
  const topAgent = topBy(inside, (s) => s.seller || "");

  const chartData = points.map((p) => ({ ...p, share: total ? (p.value / total) * 100 : 0, isBest: best !== null && p === best }));

  return (
    <article id="revenue-trend" className="mb-5 scroll-mt-20 rounded-2xl border border-blue-200 bg-surface p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-bold">Revenue Trend</h3>
          <p className="mt-0.5 text-xs text-muted">
            One bar per {unitWord}. The darkest bar is your best {unitWord}; the dashed line is the average.
          </p>
        </div>
        <div className="text-right">
          <span data-testid="trend-total" className="block text-2xl font-bold text-ink">
            {sym()} {total.toLocaleString()}
          </span>
          {change !== null && (
            <span
              data-testid="trend-change"
              className={`inline-flex items-center gap-0.5 text-xs font-semibold ${change >= 0 ? "text-emerald-600" : "text-red-600"}`}
            >
              {change >= 0 ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} />}
              {change === Infinity ? "New sales" : `${change >= 0 ? "+" : ""}${change.toFixed(1)}%`}
              <span className="font-normal text-muted"> vs the period before ({money(previous ?? 0)})</span>
            </span>
          )}
        </div>
      </div>

      {onPeriodChange && (
        <RevenueFilter
          period={period}
          onChange={onPeriodChange}
          soldCount={inside.length}
          label="Revenue for"
          note=""
        />
      )}

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="trend-tiles">
        <Tile icon={<Award size={16} />} label={`Best ${unitWord}`} strong testId="trend-best"
          value={best ? money(best.value) : "—"}
          hint={best ? `${bucketName(best, unit)} · ${best.count} sale${best.count === 1 ? "" : "s"}` : "No sales in this period"} />
        <Tile icon={<TrendingUp size={16} />} label={`Average per ${unitWord}`} value={money(average)}
          hint={`${activeBars} of ${started.length} ${unitWord}s had sales`} />
        <Tile icon={<ShoppingCart size={16} />} label="Sales" value={inside.length.toLocaleString()}
          hint={inside.length ? `${(inside.length / Math.max(1, started.length)).toFixed(1)} per ${unitWord}` : "Nothing sold yet"} />
        <Tile icon={<Receipt size={16} />} label="Average sale" value={money(inside.length ? total / inside.length : 0)}
          hint="Revenue ÷ vouchers sold" />
      </div>

      <div className="h-[300px] rounded-xl bg-surface p-2" data-testid="trend-bar-chart">
        {total === 0 ? (
          <div className="flex h-full items-center justify-center rounded-xl border border-dashed border-line text-sm text-faint">
            No sales in this period yet.
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barCategoryGap="20%">
              <CartesianGrid vertical={false} stroke="#f0f0f0" />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: "var(--hp-muted)" }} tickLine={false} axisLine={{ stroke: "var(--hp-line)" }} interval="preserveStartEnd" minTickGap={8} />
              <YAxis tick={{ fontSize: 11, fill: "var(--hp-muted)" }} tickLine={false} axisLine={false} width={56} tickFormatter={(v) => Number(v).toLocaleString()} />
              {average > 0 && <ReferenceLine y={average} stroke="var(--hp-muted)" strokeDasharray="4 4" strokeWidth={1} />}
              <Tooltip
                cursor={{ fill: "rgba(37, 99, 235, 0.06)" }}
                content={({ active, payload }) => {
                  const p = active && payload?.[0]?.payload as (typeof chartData)[number] | undefined;
                  if (!p) return null;
                  return (
                    <div className="rounded-xl border border-line bg-surface px-3 py-2 text-xs shadow-lg">
                      <p className="font-bold text-ink">{bucketName(p, unit)}</p>
                      <p className="mt-1 text-sm font-bold text-ink">{money(p.value)}</p>
                      <p className="text-ink-2">{p.count} sale{p.count === 1 ? "" : "s"}{p.count ? ` · avg ${money(p.value / p.count)}` : ""}</p>
                      <p className="text-ink-2">{p.share.toFixed(1)}% of the period</p>
                      {p.isBest && <p className="mt-1 font-semibold text-blue-700">Best {unitWord}</p>}
                    </div>
                  );
                }}
              />
              <Bar dataKey="value" radius={[4, 4, 0, 0]} maxBarSize={36}>
                {chartData.map((p) => (
                  <Cell key={p.startMs} fill={p.isBest ? BEST : BAR} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>

      {total > 0 && (
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4" data-testid="trend-highlights">
          <Highlight icon={<Clock size={15} />} label="Busiest time of day"
            value={peakHour ? hourName(Number(peakHour.key)) : "—"}
            hint={peakHour ? `${money(peakHour.revenue)} · ${peakHour.count} sales` : ""} />
          <Highlight icon={<CalendarDays size={15} />} label="Best weekday"
            value={peakWeekday ? WEEKDAY_NAMES[Number(peakWeekday.key)] : "Pick more than a day"}
            hint={peakWeekday ? `${money(peakWeekday.revenue)} · ${peakWeekday.count} sales` : ""} />
          <Highlight icon={<PackageIcon size={15} />} label="Top package"
            value={topPackage?.key ?? "—"}
            hint={topPackage ? `${money(topPackage.revenue)} · ${((topPackage.revenue / total) * 100).toFixed(0)}% of revenue` : ""} />
          <Highlight icon={<UserRound size={15} />} label="Top agent"
            value={topAgent ? agentName(topAgent.key) : "—"}
            hint={topAgent ? `${money(topAgent.revenue)} · ${topAgent.count} sales` : ""} />
        </div>
      )}
      {startHour !== 0 && (
        <p className="mt-3 text-xs text-faint">Days here start at your revenue day start time (Revenue Settings).</p>
      )}
    </article>
  );
}

function Tile({ icon, label, value, hint, strong, testId }: { icon: React.ReactNode; label: string; value: string; hint: string; strong?: boolean; testId?: string }) {
  return (
    <div data-testid={testId} className={`rounded-xl border p-3 ${strong ? "border-blue-300 bg-blue-50" : "border-line bg-surface"}`}>
      <p className={`flex items-center gap-1.5 text-xs font-semibold ${strong ? "text-blue-700" : "text-muted"}`}>
        {icon}
        {label}
      </p>
      <p className="mt-1 text-lg font-bold text-ink">{value}</p>
      <p className="truncate text-xs text-muted" title={hint}>{hint}</p>
    </div>
  );
}

function Highlight({ icon, label, value, hint }: { icon: React.ReactNode; label: string; value: string; hint: string }) {
  return (
    <div className="flex items-start gap-2.5 rounded-xl bg-soft-2 p-3">
      <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-surface text-blue-700 shadow-sm">{icon}</span>
      <div className="min-w-0">
        <p className="text-xs text-muted">{label}</p>
        <p className="truncate text-sm font-bold text-ink" title={value}>{value}</p>
        {hint && <p className="text-xs text-muted">{hint}</p>}
      </div>
    </div>
  );
}
