"use client";

// Bar charts on the Revenue page, each with its own period picker (today … last year):
//   - Revenue: online vs walk-in money per hour / day / month
//   - Packages and Voucher Batches: money (or vouchers sold) per bar, split by package / batch
//   - Vouchers: how many were generated and how many were used
// Days follow Revenue Settings (when a revenue day starts). (Exact hex colours: the theme turns
// Tailwind greens and reds black.)

import { useMemo, useState, type ReactNode } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { sym } from "@/components/dashboard/shared/currency";
import { saleTimeMs } from "@/components/dashboard/agents/agentLedger";
import { revenueDate, revenueWeekStart, startOfRevenueDate } from "@/components/dashboard/shared/revenueDay";
import type { Voucher, VoucherBatch } from "@/components/dashboard/shared/types";
import type { AgentSale } from "@/components/agent-portal/salesData";

// Fixed categorical order (validated palette): blue, orange, aqua, yellow, magenta, green, violet; grey = Other.
const COLORS = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2"];
const OTHER = "#a3a3a3";

export const RANGES = [
  { id: "today", label: "Today" },
  { id: "yesterday", label: "Yesterday" },
  { id: "this-week", label: "This Week" },
  { id: "last-week", label: "Last Week" },
  { id: "this-month", label: "This Month" },
  { id: "last-month", label: "Last Month" },
  { id: "this-year", label: "This Year" },
  { id: "last-year", label: "Last Year" },
] as const;
export type RangeId = (typeof RANGES)[number]["id"];

type Bucket = { label: string; full: string; start: number; end: number };

const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

/** The bars for a period: 24 hours, 7 days (from the week start in Revenue Settings), the days of a month, or 12 months. */
export function bucketsFor(range: RangeId, nowMs = Date.now()): Bucket[] {
  const today = revenueDate(nowMs);
  const dayBucket = (d: Date, label: string): Bucket => ({
    label,
    full: d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" }),
    start: startOfRevenueDate(d),
    end: startOfRevenueDate(addDays(d, 1)),
  });
  if (range === "today" || range === "yesterday") {
    const day = range === "today" ? today : addDays(today, -1);
    const base = startOfRevenueDate(day);
    return Array.from({ length: 24 }, (_, i) => {
      const start = base + i * 3600000;
      const h = new Date(start).getHours();
      const name = `${h % 12 === 0 ? 12 : h % 12}${h >= 12 ? "PM" : "AM"}`;
      return { label: name, full: `${name}, ${day.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}`, start, end: start + 3600000 };
    });
  }
  if (range === "this-week" || range === "last-week") {
    const thisWeek = revenueDate(revenueWeekStart(new Date(nowMs)));
    const first = addDays(thisWeek, range === "last-week" ? -7 : 0);
    return Array.from({ length: 7 }, (_, i) => {
      const d = addDays(first, i);
      return dayBucket(d, `${d.toLocaleDateString("en-GB", { weekday: "short" })} ${String(d.getDate()).padStart(2, "0")}`);
    });
  }
  if (range === "this-month" || range === "last-month") {
    const first = new Date(today.getFullYear(), today.getMonth() - (range === "last-month" ? 1 : 0), 1);
    const days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    return Array.from({ length: days }, (_, i) => dayBucket(addDays(first, i), String(i + 1)));
  }
  const year = today.getFullYear() - (range === "last-year" ? 1 : 0);
  return Array.from({ length: 12 }, (_, m) => {
    const first = new Date(year, m, 1);
    return {
      label: first.toLocaleDateString("en-GB", { month: "short" }),
      full: first.toLocaleDateString("en-GB", { month: "long", year: "numeric" }),
      start: startOfRevenueDate(first),
      end: startOfRevenueDate(new Date(year, m + 1, 1)),
    };
  });
}

/** One thing that happened: when, which series it belongs to, and how much it adds. */
type Item = { ms: number; series: string; value: number };
type Series = { key: string; label: string; color: string };

const money = (v: number) => `${sym()} ${(Math.round(v * 100) / 100).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
const count = (v: number) => v.toLocaleString();

/** Keep the biggest few series (by total in the chosen period) and fold the rest into "Other". */
function topSeries(items: Item[], max = COLORS.length): { series: Series[]; items: Item[] } {
  const totals = new Map<string, number>();
  for (const it of items) totals.set(it.series, (totals.get(it.series) ?? 0) + it.value);
  const names = [...totals.entries()].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).map(([k]) => k);
  const kept = names.length > max ? names.slice(0, max - 1) : names;
  const keptSet = new Set(kept);
  // Colours go by name (alphabetical), not by rank, so a package keeps its colour when the numbers move.
  const series: Series[] = [...kept].sort((a, b) => a.localeCompare(b)).map((k, i) => ({ key: k, label: k, color: COLORS[i] }));
  if (names.length > kept.length) series.push({ key: "__other", label: "Other", color: OTHER });
  return { series, items: items.map((it) => (keptSet.has(it.series) ? it : { ...it, series: "__other" })) };
}

function RangeSelect({ id, title, range, onRange }: { id: string; title: string; range: RangeId; onRange: (r: RangeId) => void }) {
  return (
    <select
      aria-label={`${title} period`}
      data-testid={`${id}-range`}
      value={range}
      onChange={(e) => onRange(e.target.value as RangeId)}
      className="h-9 rounded-lg border border-[#d4d4d4] bg-white px-3 text-sm font-semibold text-[#1a1a1a] outline-none focus:border-[#257de0]"
    >
      {RANGES.map((r) => (
        <option key={r.id} value={r.id}>
          {r.label}
        </option>
      ))}
    </select>
  );
}

function ChartCard({
  id,
  title,
  subtitle,
  range,
  onRange,
  extra,
  series,
  items,
  buckets,
  format,
  stacked = true,
}: {
  id: string;
  title: string;
  subtitle: string;
  range: RangeId;
  onRange: (r: RangeId) => void;
  extra?: ReactNode;
  series: Series[];
  items: Item[];
  buckets: Bucket[];
  format: (v: number) => string;
  /** false: the series are separate counts (side-by-side bars), not parts of one total. */
  stacked?: boolean;
}) {
  const data = useMemo(() => {
    const rows = buckets.map((b) => ({ label: b.label, full: b.full, total: 0, ...Object.fromEntries(series.map((s) => [s.key, 0])) }) as Record<string, number | string>);
    for (const it of items) {
      const i = buckets.findIndex((b) => it.ms >= b.start && it.ms < b.end);
      if (i < 0) continue;
      rows[i][it.series] = ((rows[i][it.series] as number) ?? 0) + it.value;
      rows[i].total = (rows[i].total as number) + it.value;
    }
    return rows;
  }, [buckets, items, series]);
  const totals = series.map((s) => ({ ...s, value: data.reduce((sum, r) => sum + ((r[s.key] as number) ?? 0), 0) }));
  const grand = totals.reduce((sum, s) => sum + s.value, 0);

  return (
    <div id={id} data-testid={id} className="scroll-mt-20 rounded-2xl border border-[#e6e6e6] bg-white shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#f0f0f0] px-5 py-4">
        <div>
          <h3 className="text-base font-bold text-[#1a1a1a]">{title}</h3>
          <p className="text-xs text-[#737373]">{subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {extra}
          <RangeSelect id={id} title={title} range={range} onRange={onRange} />
        </div>
      </div>
      <div className="flex flex-wrap gap-x-8 gap-y-1 px-5 pt-4">
        {stacked ? (
          <div>
            <p className="text-2xl font-black text-[#1a1a1a]" data-testid={`${id}-total`}>{format(grand)}</p>
            <p className="text-xs text-[#737373]">{RANGES.find((r) => r.id === range)?.label}</p>
          </div>
        ) : (
          totals.map((s) => (
            <div key={s.key}>
              <p className="text-2xl font-black text-[#1a1a1a]" data-testid={`${id}-${s.key}`}>{format(s.value)}</p>
              <p className="text-xs text-[#737373]">{s.label.toLowerCase()}, {RANGES.find((r) => r.id === range)?.label.toLowerCase()}</p>
            </div>
          ))
        )}
      </div>
      <div className="h-64 px-2 pt-2">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }} barCategoryGap="22%" barGap={2}>
            <CartesianGrid vertical={false} stroke="#ececec" />
            <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: "#e6e6e6" }} tick={{ fontSize: 11, fill: "#737373" }} interval="preserveStartEnd" minTickGap={6} />
            <YAxis tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "#737373" }} width={44} allowDecimals={false} />
            <Tooltip
              cursor={{ fill: "rgba(0,0,0,0.04)" }}
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const row = payload[0].payload as Record<string, number | string>;
                return (
                  <div className="rounded-lg border border-[#e6e6e6] bg-white px-3 py-2 text-xs shadow-lg">
                    <p className="mb-1 font-bold text-[#1a1a1a]">{row.full}</p>
                    {series.map((s) => (
                      <p key={s.key} className="flex items-center gap-2 text-[#525252]">
                        <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: s.color }} />
                        <span className="flex-1">{s.label}</span>
                        <span className="pl-3 font-semibold text-[#1a1a1a]">{format((row[s.key] as number) ?? 0)}</span>
                      </p>
                    ))}
                    {stacked && series.length > 1 && <p className="mt-1 border-t border-[#f0f0f0] pt-1 font-bold text-[#1a1a1a]">Total {format(row.total as number)}</p>}
                  </div>
                );
              }}
            />
            {series.map((s, i) => (
              <Bar
                key={s.key}
                dataKey={s.key}
                name={s.label}
                stackId={stacked ? "a" : undefined}
                fill={s.color}
                stroke={stacked ? "#fff" : undefined}
                strokeWidth={stacked ? 1 : 0}
                maxBarSize={stacked ? 40 : 22}
                radius={!stacked || i === series.length - 1 ? [4, 4, 0, 0] : 0}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
      <div className="flex flex-wrap justify-center gap-x-4 gap-y-1.5 px-5 pb-4 pt-2 text-xs text-[#525252]">
        {series.length === 0 && <span className="text-[#a3a3a3]">Nothing in this period.</span>}
        {totals.map((s) => (
          <span key={s.key} className="flex items-center gap-1.5">
            <span className="inline-block h-3 w-3 rounded-sm" style={{ background: s.color }} />
            {s.label}
            {stacked && <span className="font-semibold text-[#1a1a1a]">{format(s.value)}</span>}
          </span>
        ))}
      </div>
    </div>
  );
}

function useRange(initial: RangeId = "this-week") {
  const [range, setRange] = useState<RangeId>(initial);
  // Worked out on every render so a change in Revenue Settings (day start, week start) shows at once.
  const buckets = bucketsFor(range);
  const inRange = (ms: number) => buckets.length > 0 && ms >= buckets[0].start && ms < buckets[buckets.length - 1].end;
  return { range, setRange, buckets, inRange };
}

function MetricToggle({ value, onChange, testId }: { value: "money" | "count"; onChange: (v: "money" | "count") => void; testId: string }) {
  return (
    <div className="flex rounded-lg border border-[#d4d4d4] p-0.5 text-xs font-semibold" data-testid={testId}>
      {(["money", "count"] as const).map((v) => (
        <button
          key={v}
          type="button"
          onClick={() => onChange(v)}
          className={`rounded-md px-2.5 py-1.5 ${value === v ? "bg-[#1a1a1a] text-white" : "text-[#525252] hover:bg-[#f4f4f4]"}`}
        >
          {v === "money" ? "Revenue" : "Vouchers sold"}
        </button>
      ))}
    </div>
  );
}

/** Online vs walk-in sales. */
export function SalesChannelChart({ sales }: { sales: AgentSale[] }) {
  const { range, setRange, buckets, inRange } = useRange();
  const series: Series[] = [
    { key: "online", label: "Online Sales", color: COLORS[2] },
    { key: "walkin", label: "Walk-in Sales", color: COLORS[0] },
  ];
  const items = sales
    .filter((s) => inRange(saleTimeMs(s.voucher)))
    .map((s) => ({ ms: saleTimeMs(s.voucher), series: s.voucher.saleType === "Online" ? "online" : "walkin", value: s.amount }));
  return <ChartCard id="period-sales" title="Revenue" subtitle="Online purchases and walk-in (agent or admin) sales." range={range} onRange={setRange} series={series} items={items} buckets={buckets} format={money} />;
}

/** Sales split by package. */
export function PackagesChart({ sales }: { sales: AgentSale[] }) {
  const { range, setRange, buckets, inRange } = useRange();
  const [metric, setMetric] = useState<"money" | "count">("money");
  const raw = sales
    .filter((s) => inRange(saleTimeMs(s.voucher)))
    .map((s) => ({ ms: saleTimeMs(s.voucher), series: s.voucher.packageName || "Unknown", value: metric === "money" ? s.amount : 1 }));
  const { series, items } = topSeries(raw);
  return (
    <ChartCard
      id="period-packages"
      title="Packages"
      subtitle={metric === "money" ? "Revenue from each package." : "Vouchers sold for each package."}
      range={range}
      onRange={setRange}
      extra={<MetricToggle value={metric} onChange={setMetric} testId="period-packages-metric" />}
      series={series}
      items={items}
      buckets={buckets}
      format={metric === "money" ? money : count}
    />
  );
}

/** Sales split by voucher batch. */
export function BatchesChart({ sales, batches }: { sales: AgentSale[]; batches: VoucherBatch[] }) {
  const { range, setRange, buckets, inRange } = useRange();
  const [metric, setMetric] = useState<"money" | "count">("money");
  const names = new Map(batches.map((b) => [b.id, b.reference || b.packageName]));
  const raw = sales
    .filter((s) => inRange(saleTimeMs(s.voucher)))
    .map((s) => ({
      ms: saleTimeMs(s.voucher),
      series: s.voucher.batchId ? names.get(s.voucher.batchId) ?? "Deleted batch" : "No batch (online or single)",
      value: metric === "money" ? s.amount : 1,
    }));
  const { series, items } = topSeries(raw);
  return (
    <ChartCard
      id="period-batches"
      title="Voucher Batches"
      subtitle={metric === "money" ? "Revenue from each voucher batch." : "Vouchers sold from each batch."}
      range={range}
      onRange={setRange}
      extra={<MetricToggle value={metric} onChange={setMetric} testId="period-batches-metric" />}
      series={series}
      items={items}
      buckets={buckets}
      format={metric === "money" ? money : count}
    />
  );
}

/** Vouchers generated vs used. */
export function VouchersChart({ vouchers }: { vouchers: Voucher[] }) {
  const { range, setRange, buckets, inRange } = useRange();
  const series: Series[] = [
    { key: "generated", label: "Generated", color: COLORS[0] },
    { key: "used", label: "Used", color: COLORS[1] },
  ];
  const items: Item[] = [];
  for (const v of vouchers) {
    if (v.generatedAtMs && inRange(v.generatedAtMs)) items.push({ ms: v.generatedAtMs, series: "generated", value: 1 });
    if (v.status === "Used" && inRange(saleTimeMs(v))) items.push({ ms: saleTimeMs(v), series: "used", value: 1 });
  }
  return (
    <ChartCard
      id="period-vouchers"
      title="Vouchers"
      subtitle="How many vouchers were generated and how many were used."
      range={range}
      onRange={setRange}
      series={series}
      items={items}
      buckets={buckets}
      format={count}
      stacked={false}
    />
  );
}

/** All four, two per row on wide screens. */
export function PeriodCharts({ sales, vouchers, batches }: { sales: AgentSale[]; vouchers: Voucher[]; batches: VoucherBatch[] }) {
  return (
    <div id="period-charts" className="mb-5 grid scroll-mt-20 gap-4 xl:grid-cols-2">
      <SalesChannelChart sales={sales} />
      <VouchersChart vouchers={vouchers} />
      <PackagesChart sales={sales} />
      <BatchesChart sales={sales} batches={batches} />
    </div>
  );
}
