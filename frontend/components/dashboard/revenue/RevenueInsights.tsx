"use client";

// Revenue page, top section: the at-a-glance charts and breakdowns.
//   - Revenue with 7D / 30D / This month / Monthly, and the total
//   - Data usage, last 7 days
//   - Daily revenue, last 30 days (amount on each bar)
//   - Monthly data usage (download / upload, last 6 months) and the upload vs download ring
//   - Busiest hours: sessions started per hour of the day, last 7 days
//   - Breakdown by package, batch and router (given, sold, remaining, money)
// Money = sold vouchers (giveaways left out) + PPPoE customers' payments. Days follow Revenue Settings.
// Colours: one hue per single-series chart; download blue / upload orange from the validated palette.

import { useEffect, useId, useMemo, useState, type ReactNode } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { sym } from "@/components/dashboard/shared/currency";
import { saleTimeMs } from "@/components/dashboard/agents/agentLedger";
import { revenueDate, startOfRevenueDate } from "@/components/dashboard/shared/revenueDay";
import { fmtBytes } from "@/components/dashboard/routers/detail/routerUsageMath";
import type { RouterUsage } from "@/components/dashboard/routers/detail/routerUsageTypes";
import type { AgentSale } from "@/components/agent-portal/salesData";
import type { Package, Voucher, VoucherBatch } from "@/components/dashboard/shared/types";
import type { RouterInfo } from "@/components/dashboard/data/dashboard-data";
import type { AgentProfile } from "@/components/dashboard/shared/types";

const BLUE = "#257de0";
const ORANGE = "#f47230";
const GREEN = "#00a37a";
const DAY = 86_400_000;

export type MoneyIn = { ms: number; amount: number; routerIp: string | null; kind: "voucher" | "pppoe" };

const money = (n: number) => `${sym()} ${n.toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
const moneyTick = (n: number) => (n >= 1000 ? `${sym()}${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k` : `${sym()}${Math.round(n)}`);
const axis = { tickLine: false, tick: { fontSize: 11, fill: "var(--hp-muted)" } } as const;

function Card({ title, subtitle, right, children, testId }: { title: string; subtitle?: string; right?: ReactNode; children: ReactNode; testId: string }) {
  return (
    <article className="rounded-2xl border border-line bg-surface shadow-sm" data-testid={testId}>
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-line-soft px-5 py-4">
        <div>
          <h3 className="text-base font-bold text-ink">{title}</h3>
          {subtitle && <p className="text-xs text-muted">{subtitle}</p>}
        </div>
        {right}
      </header>
      {children}
    </article>
  );
}

function Empty({ text }: { text: string }) {
  return <div className="grid h-56 place-items-center px-5 text-center text-sm text-faint">{text}</div>;
}

function Tip({ title, rows }: { title: string; rows: { color?: string; label: string; value: string }[] }) {
  return (
    <div className="rounded-lg border border-line bg-surface px-3 py-2 text-xs shadow-lg">
      <p className="mb-1 font-bold text-ink">{title}</p>
      {rows.map((r) => (
        <p key={r.label} className="flex items-center gap-2 text-ink-2">
          {r.color && <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: r.color }} />}
          <span className="flex-1">{r.label}</span>
          <span className="pl-3 font-semibold text-ink">{r.value}</span>
        </p>
      ))}
    </div>
  );
}

function Gradient({ id, color }: { id: string; color: string }) {
  return (
    <defs>
      <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor={color} stopOpacity={1} />
        <stop offset="100%" stopColor={color} stopOpacity={0.35} />
      </linearGradient>
    </defs>
  );
}

type Slot = { label: string; full: string; start: number; end: number };

function daySlots(count: number, nowMs: number): Slot[] {
  const today = revenueDate(nowMs);
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - (count - 1 - i));
    const next = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
    return {
      label: count <= 7 ? d.toLocaleDateString("en-GB", { day: "2-digit", weekday: "short" }) : d.toLocaleDateString("en-GB", { day: "2-digit", month: "short" }),
      full: d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" }),
      start: startOfRevenueDate(d),
      end: startOfRevenueDate(next),
    };
  });
}

function monthSlots(count: number, nowMs: number): Slot[] {
  const today = revenueDate(nowMs);
  return Array.from({ length: count }, (_, i) => {
    const first = new Date(today.getFullYear(), today.getMonth() - (count - 1 - i), 1);
    const next = new Date(first.getFullYear(), first.getMonth() + 1, 1);
    return {
      label: first.toLocaleDateString("en-GB", { month: "short", year: "2-digit" }),
      full: first.toLocaleDateString("en-GB", { month: "long", year: "numeric" }),
      start: startOfRevenueDate(first),
      end: startOfRevenueDate(next),
    };
  });
}

function sumInto<T extends { ms: number }>(slots: Slot[], items: T[], value: (it: T) => number) {
  const totals = slots.map(() => 0);
  for (const it of items) {
    const i = slots.findIndex((s) => it.ms >= s.start && it.ms < s.end);
    if (i >= 0) totals[i] += value(it);
  }
  return totals;
}

// ---------- Revenue with a range switch ----------

type Range = "7d" | "30d" | "month" | "monthly";
const RANGES: { key: Range; label: string; title: string }[] = [
  { key: "7d", label: "7D", title: "Last 7 days" },
  { key: "30d", label: "30D", title: "Last 30 days" },
  { key: "month", label: "This month", title: "This month" },
  { key: "monthly", label: "Monthly", title: "Last 12 months" },
];

function RevenueRangeCard({ items, nowMs }: { items: MoneyIn[]; nowMs: number }) {
  const [range, setRange] = useState<Range>("month");
  const grad = useId().replace(/:/g, "");
  const slots =
    range === "7d" ? daySlots(7, nowMs) : range === "30d" ? daySlots(30, nowMs) : range === "monthly" ? monthSlots(12, nowMs) : daySlots(revenueDate(nowMs).getDate(), nowMs);
  const vouchers = sumInto(slots, items.filter((i) => i.kind === "voucher"), (i) => i.amount);
  const pppoe = sumInto(slots, items.filter((i) => i.kind === "pppoe"), (i) => i.amount);
  const data = slots.map((s, i) => ({ ...s, total: vouchers[i] + pppoe[i], vouchers: vouchers[i], pppoe: pppoe[i] }));
  const total = data.reduce((sum, d) => sum + d.total, 0);
  const title = RANGES.find((r) => r.key === range)!.title;

  return (
    <Card
      testId="insight-revenue"
      title={`Revenue (${title})`}
      right={
        <div className="flex rounded-xl bg-soft p-1 text-xs font-semibold" role="tablist" aria-label="Revenue range">
          {RANGES.map((r) => (
            <button
              key={r.key}
              type="button"
              role="tab"
              aria-selected={range === r.key}
              data-testid={`insight-range-${r.key}`}
              onClick={() => setRange(r.key)}
              className={`rounded-lg px-3 py-1.5 ${range === r.key ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink"}`}
            >
              {r.label}
            </button>
          ))}
        </div>
      }
    >
      <p className="px-5 pt-4 text-2xl font-black text-ink" data-testid="insight-revenue-total">
        {money(total)}
      </p>
      <div className="h-64 px-2 pb-3 pt-2">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 12, left: 4, bottom: 0 }} barCategoryGap="18%">
            <Gradient id={grad} color={BLUE} />
            <CartesianGrid vertical={false} stroke="var(--hp-line-soft)" strokeDasharray="4 4" />
            <XAxis dataKey="label" {...axis} axisLine={{ stroke: "var(--hp-line)" }} interval="preserveStartEnd" minTickGap={8} />
            <YAxis {...axis} axisLine={false} width={56} tickFormatter={moneyTick} />
            <Tooltip
              cursor={{ fill: "rgba(0,0,0,0.04)" }}
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const row = payload[0].payload as (typeof data)[number];
                return (
                  <Tip
                    title={row.full}
                    rows={[
                      { label: "Vouchers", value: money(row.vouchers) },
                      ...(row.pppoe ? [{ label: "PPPoE payments", value: money(row.pppoe) }] : []),
                      { label: "Total", value: money(row.total) },
                    ]}
                  />
                );
              }}
            />
            <Bar dataKey="total" name="Revenue" fill={`url(#${grad})`} radius={[6, 6, 0, 0]} maxBarSize={44} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}

// ---------- Daily revenue, 30 days, amount on each bar ----------

function DailyRevenueCard({ items, nowMs }: { items: MoneyIn[]; nowMs: number }) {
  const slots = daySlots(30, nowMs);
  const totals = sumInto(slots, items, (i) => i.amount);
  const data = slots.map((s, i) => ({ ...s, total: totals[i] }));
  return (
    <Card testId="insight-daily" title="Revenue trend (last 30 days)" subtitle="Money in each day: vouchers sold and PPPoE payments">
      <div className="h-72 px-2 pb-2 pt-4">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 28, right: 12, left: 4, bottom: 8 }} barCategoryGap="22%">
            <CartesianGrid vertical={false} stroke="var(--hp-line-soft)" />
            <XAxis dataKey="label" {...axis} axisLine={{ stroke: "var(--hp-line)" }} interval={0} angle={-40} textAnchor="end" height={46} />
            <YAxis {...axis} axisLine={false} width={56} tickFormatter={moneyTick} />
            <Tooltip
              cursor={{ fill: "rgba(0,0,0,0.04)" }}
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const row = payload[0].payload as (typeof data)[number];
                return <Tip title={row.full} rows={[{ label: "Revenue", value: money(row.total) }]} />;
              }}
            />
            <Bar dataKey="total" fill={GREEN} fillOpacity={0.85} radius={[4, 4, 0, 0]} maxBarSize={30}>
              <LabelList
                dataKey="total"
                position="top"
                angle={-90}
                offset={14}
                formatter={(v: unknown) => (Number(v) > 0 ? Math.round(Number(v)).toLocaleString() : "")}
                style={{ fontSize: 10, fontWeight: 700, fill: "var(--hp-ink-2)" }}
              />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}

// ---------- Data usage (all routers in view) ----------

type Usage = { ms: number; down: number; up: number; starts: number; hourly: boolean };

/** Hourly (35 days) and daily (older) usage of every router in view, added up. Refreshed every minute. */
function useUsage(routerIps: string[]) {
  const key = [...routerIps].sort().join(",");
  const [rows, setRows] = useState<Usage[] | null>(null);
  useEffect(() => {
    let alive = true;
    const ips = key ? key.split(",") : [];
    async function load() {
      const results = await Promise.all(
        ips.map((ip) =>
          fetch(`/api/routers/usage?ip=${encodeURIComponent(ip)}`, { cache: "no-store", credentials: "same-origin" })
            .then((r) => (r.ok ? (r.json() as Promise<RouterUsage>) : null))
            .catch(() => null),
        ),
      );
      const out: Usage[] = [];
      for (const u of results) {
        if (!u) continue;
        for (const h of u.hours ?? []) out.push({ ms: Date.parse(`${h.h}:00:00Z`), down: h.down, up: h.up, starts: h.starts, hourly: true });
        for (const d of u.days ?? []) out.push({ ms: Date.parse(`${d.d}T12:00:00Z`), down: d.down, up: d.up, starts: d.starts, hourly: false });
      }
      if (alive) setRows(out);
    }
    void load();
    const id = window.setInterval(() => {
      if (!document.hidden) void load();
    }, 60_000);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [key]);
  return rows;
}

const gbTick = (n: number) => fmtBytes(n).replace(/\.0+ /, " ");

function UsageWeekCard({ usage, nowMs }: { usage: Usage[] | null; nowMs: number }) {
  const grad = useId().replace(/:/g, "");
  const slots = daySlots(7, nowMs);
  const totals = sumInto(slots, usage ?? [], (u) => u.down + u.up);
  const data = slots.map((s, i) => ({ ...s, total: totals[i] }));
  const sum = totals.reduce((a, b) => a + b, 0);
  return (
    <Card testId="insight-usage-week" title="Data usage (last 7 days)">
      <p className="px-5 pt-4 text-2xl font-black text-ink">{usage ? fmtBytes(sum) : "…"}</p>
      {usage && sum === 0 ? (
        <Empty text="No data usage reported by your routers in the last 7 days." />
      ) : (
        <div className="h-64 px-2 pb-3 pt-2">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 8, right: 12, left: 4, bottom: 0 }} barCategoryGap="18%">
              <Gradient id={grad} color={BLUE} />
              <CartesianGrid vertical={false} stroke="var(--hp-line-soft)" strokeDasharray="4 4" />
              <XAxis dataKey="label" {...axis} axisLine={{ stroke: "var(--hp-line)" }} />
              <YAxis {...axis} axisLine={false} width={62} tickFormatter={gbTick} />
              <Tooltip
                cursor={{ fill: "rgba(0,0,0,0.04)" }}
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const row = payload[0].payload as (typeof data)[number];
                  return <Tip title={row.full} rows={[{ label: "Data used", value: fmtBytes(row.total) }]} />;
                }}
              />
              <Bar dataKey="total" fill={`url(#${grad})`} radius={[6, 6, 0, 0]} maxBarSize={56} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </Card>
  );
}

function Legend({ items }: { items: { color: string; label: string }[] }) {
  return (
    <div className="flex flex-wrap justify-center gap-x-4 gap-y-1 px-5 pb-4 text-xs text-ink-2">
      {items.map((i) => (
        <span key={i.label} className="flex items-center gap-1.5">
          <span className="inline-block h-3 w-3 rounded-full" style={{ background: i.color }} />
          {i.label}
        </span>
      ))}
    </div>
  );
}

function MonthlyUsageCard({ usage, nowMs }: { usage: Usage[] | null; nowMs: number }) {
  const slots = monthSlots(6, nowMs);
  const down = sumInto(slots, usage ?? [], (u) => u.down);
  const up = sumInto(slots, usage ?? [], (u) => u.up);
  const data = slots.map((s, i) => ({ ...s, down: down[i], up: up[i] }));
  const any = down.some(Boolean) || up.some(Boolean);
  return (
    <Card testId="insight-usage-monthly" title="Monthly data usage" subtitle="Download and upload, last 6 months">
      {usage && !any ? (
        <Empty text="No data usage reported yet." />
      ) : (
        <>
          <div className="h-64 px-2 pt-4">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data} margin={{ top: 8, right: 12, left: 4, bottom: 0 }} barCategoryGap="28%">
                <CartesianGrid vertical={false} stroke="var(--hp-line-soft)" />
                <XAxis dataKey="label" {...axis} axisLine={{ stroke: "var(--hp-line)" }} />
                <YAxis {...axis} axisLine={false} width={62} tickFormatter={gbTick} />
                <Tooltip
                  cursor={{ fill: "rgba(0,0,0,0.04)" }}
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const row = payload[0].payload as (typeof data)[number];
                    return (
                      <Tip
                        title={row.full}
                        rows={[
                          { color: BLUE, label: "Download", value: fmtBytes(row.down) },
                          { color: ORANGE, label: "Upload", value: fmtBytes(row.up) },
                          { label: "Total", value: fmtBytes(row.down + row.up) },
                        ]}
                      />
                    );
                  }}
                />
                <Bar dataKey="down" stackId="u" fill={BLUE} stroke="var(--hp-surface)" strokeWidth={2} maxBarSize={64} />
                <Bar dataKey="up" stackId="u" fill={ORANGE} stroke="var(--hp-surface)" strokeWidth={2} radius={[4, 4, 0, 0]} maxBarSize={64} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <Legend items={[{ color: BLUE, label: "Download" }, { color: ORANGE, label: "Upload" }]} />
        </>
      )}
    </Card>
  );
}

function BandwidthCard({ usage, nowMs }: { usage: Usage[] | null; nowMs: number }) {
  const since = nowMs - 7 * DAY;
  let down = 0;
  let up = 0;
  for (const u of usage ?? []) if (u.ms >= since) { down += u.down; up += u.up; }
  const total = down + up;
  const data = [
    { name: "Download", value: down, color: BLUE },
    { name: "Upload", value: up, color: ORANGE },
  ];
  return (
    <Card testId="insight-bandwidth" title="Download vs upload" subtitle="Share of data, last 7 days">
      {usage && total === 0 ? (
        <Empty text="No data usage reported in the last 7 days." />
      ) : (
        <>
          <div className="relative h-64 pt-4">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={data} dataKey="value" nameKey="name" innerRadius="58%" outerRadius="85%" startAngle={90} endAngle={-270} stroke="var(--hp-surface)" strokeWidth={2}>
                  {data.map((d) => (
                    <Cell key={d.name} fill={d.color} />
                  ))}
                </Pie>
                <Tooltip
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const d = payload[0].payload as (typeof data)[number];
                    return <Tip title={d.name} rows={[{ color: d.color, label: `${Math.round((d.value / (total || 1)) * 100)}%`, value: fmtBytes(d.value) }]} />;
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 grid place-items-center pt-4 text-center">
              <div>
                <p className="text-lg font-black text-ink">{fmtBytes(total)}</p>
                <p className="text-[11px] text-muted">in 7 days</p>
              </div>
            </div>
          </div>
          <Legend
            items={[
              { color: ORANGE, label: `Upload ${fmtBytes(up)} (${Math.round((up / (total || 1)) * 100)}%)` },
              { color: BLUE, label: `Download ${fmtBytes(down)} (${Math.round((down / (total || 1)) * 100)}%)` },
            ]}
          />
        </>
      )}
    </Card>
  );
}

function PeakHoursCard({ usage, nowMs }: { usage: Usage[] | null; nowMs: number }) {
  const grad = useId().replace(/:/g, "");
  const since = nowMs - 7 * DAY;
  const counts = Array.from({ length: 24 }, () => 0);
  for (const u of usage ?? []) if (u.hourly && u.ms >= since) counts[new Date(u.ms).getHours()] += u.starts;
  const data = counts.map((n, h) => ({ label: `${String(h).padStart(2, "0")}:00`, sessions: n }));
  const peak = counts.indexOf(Math.max(...counts));
  const any = counts.some(Boolean);
  return (
    <Card
      testId="insight-peak"
      title="Busiest hours"
      subtitle="Sessions started in each hour of the day, last 7 days"
      right={any ? <span className="rounded-full bg-soft px-3 py-1 text-xs font-semibold text-ink-2">Busiest: {data[peak].label}</span> : undefined}
    >
      {usage && !any ? (
        <Empty text="No sessions reported in the last 7 days." />
      ) : (
        <div className="h-64 px-2 pb-3 pt-4">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id={grad} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={BLUE} stopOpacity={0.3} />
                  <stop offset="100%" stopColor={BLUE} stopOpacity={0.05} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} stroke="var(--hp-line-soft)" />
              <XAxis dataKey="label" {...axis} axisLine={{ stroke: "var(--hp-line)" }} interval={1} />
              <YAxis {...axis} axisLine={false} width={40} allowDecimals={false} />
              <Tooltip
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const row = payload[0].payload as (typeof data)[number];
                  return <Tip title={row.label} rows={[{ color: BLUE, label: "Sessions started", value: String(row.sessions) }]} />;
                }}
              />
              <Area type="monotone" dataKey="sessions" stroke={BLUE} strokeWidth={2} fill={`url(#${grad})`} dot={{ r: 3, fill: BLUE, stroke: "var(--hp-surface)", strokeWidth: 2 }} activeDot={{ r: 5 }} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
    </Card>
  );
}

// ---------- Breakdown tables ----------

function Table({ title, subtitle, head, rows, empty, testId }: { title: string; subtitle?: string; head: { label: string; right?: boolean }[]; rows: ReactNode[][]; empty: string; testId: string }) {
  return (
    <article className="overflow-hidden rounded-2xl border border-line bg-surface shadow-sm" data-testid={testId}>
      <header className="border-b border-line-soft px-5 py-4">
        <h3 className="text-base font-bold text-ink">{title}</h3>
        {subtitle && <p className="text-xs text-muted">{subtitle}</p>}
      </header>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-line-soft text-xs text-muted">
              {head.map((h) => (
                <th key={h.label} className={`whitespace-nowrap px-5 py-3 font-semibold ${h.right ? "text-right" : ""}`}>
                  {h.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={head.length} className="px-5 py-8 text-center text-sm text-faint">
                  {empty}
                </td>
              </tr>
            )}
            {rows.map((cells, r) => (
              <tr key={r} className="border-b border-line-soft last:border-0" data-testid={`${testId}-row`}>
                {cells.map((c, i) => (
                  <td key={i} className={`px-5 py-3 ${i === 0 ? "font-semibold text-ink" : "text-ink-2"} ${head[i]?.right ? "text-right font-bold text-ink" : ""}`}>
                    {c}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </article>
  );
}

function Breakdowns({
  vouchers,
  batches,
  sales,
  items,
  routers,
}: {
  vouchers: Voucher[];
  batches: VoucherBatch[];
  sales: AgentSale[];
  items: MoneyIn[];
  routers: RouterInfo[];
}) {
  const soldBy = new Map<string, number>();
  for (const s of sales) soldBy.set(s.voucher.code, s.amount);

  const byPackage = new Map<string, { batches: Set<string>; given: number; sold: number; left: number; money: number }>();
  for (const v of vouchers) {
    const row = byPackage.get(v.packageName) ?? { batches: new Set<string>(), given: 0, sold: 0, left: 0, money: 0 };
    row.given += 1;
    if (v.status === "Used") row.sold += 1;
    if (v.status === "Available") row.left += 1;
    row.money += soldBy.get(v.code) ?? 0;
    const ref = batches.find((b) => b.id === v.batchId)?.reference;
    if (ref) row.batches.add(ref);
    byPackage.set(v.packageName, row);
  }

  const batchRows = batches
    .slice()
    .sort((a, b) => b.createdAtMs - a.createdAtMs)
    .map((b) => {
      const mine = vouchers.filter((v) => v.batchId === b.id);
      const delivery = mine[0]?.delivery ?? "Printed";
      return {
        b,
        given: mine.length || b.count,
        delivery: b.isGiveaway ? "Giveaway" : delivery,
        sold: mine.filter((v) => v.status === "Used").length,
        left: mine.filter((v) => v.status === "Available").length,
        money: mine.reduce((sum, v) => sum + (soldBy.get(v.code) ?? 0), 0),
      };
    });

  const routerRows = routers.map((r) => {
    const mine = items.filter((i) => i.routerIp === r.ip);
    const latest = mine.reduce((max, i) => Math.max(max, i.ms), 0);
    return {
      r,
      vouchers: mine.filter((i) => i.kind === "voucher").length,
      pppoe: mine.filter((i) => i.kind === "pppoe").length,
      latest,
      money: mine.reduce((sum, i) => sum + i.amount, 0),
    };
  });
  const noRouter = items.filter((i) => !i.routerIp);

  const when = (ms: number) => (ms ? new Date(ms).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—");

  return (
    <div className="space-y-5">
      <Table
        testId="breakdown-package"
        title="Breakdown by package"
        subtitle="Vouchers made for each package, how many sold, how many are left, and the money they brought in"
        head={[{ label: "Package" }, { label: "Batches" }, { label: "Given" }, { label: "Sold" }, { label: "Remaining" }, { label: "Revenue", right: true }]}
        empty="No vouchers yet."
        rows={[...byPackage.entries()]
          .sort((a, b) => b[1].money - a[1].money)
          .map(([name, row]) => [
            name,
            <span key="b" className="text-xs text-muted">
              {[...row.batches].slice(0, 3).join(", ") || "—"}
              {row.batches.size > 3 ? ` +${row.batches.size - 3}` : ""}
            </span>,
            row.given,
            row.sold,
            row.left,
            money(row.money),
          ])}
      />
      <Table
        testId="breakdown-batch"
        title="Breakdown by batch"
        head={[{ label: "Batch" }, { label: "Package" }, { label: "Given" }, { label: "Delivery" }, { label: "Sold" }, { label: "Remaining" }, { label: "Revenue", right: true }]}
        empty="No voucher batches yet."
        rows={batchRows.map((x) => [x.b.reference, x.b.packageName, x.given, x.delivery, x.sold, x.left, money(x.money)])}
      />
      <Table
        testId="breakdown-router"
        title="Breakdown by router"
        subtitle="Vouchers count on the router their batch was made for (or the agent's router); PPPoE payments on the customer's router"
        head={[{ label: "Router" }, { label: "Vouchers sold" }, { label: "PPPoE payments" }, { label: "Latest sale" }, { label: "Revenue", right: true }]}
        empty="No routers yet."
        rows={[
          ...routerRows.sort((a, b) => b.money - a.money).map((x) => [x.r.name.split(" (")[0], x.vouchers, x.pppoe, when(x.latest), money(x.money)]),
          ...(noRouter.length
            ? [[
                <span key="n" className="text-muted">Any router</span>,
                noRouter.filter((i) => i.kind === "voucher").length,
                noRouter.filter((i) => i.kind === "pppoe").length,
                when(noRouter.reduce((m, i) => Math.max(m, i.ms), 0)),
                money(noRouter.reduce((s, i) => s + i.amount, 0)),
              ]]
            : []),
        ]}
      />
    </div>
  );
}

// ---------- The section ----------

export function RevenueInsights({
  sales,
  pppoe,
  vouchers,
  batches,
  routers,
  agents,
}: {
  sales: AgentSale[];
  /** PPPoE payments inside the page's site / router filter. */
  pppoe: { ms: number; amount: number; routerIp: string }[];
  vouchers: Voucher[];
  batches: VoucherBatch[];
  routers: RouterInfo[];
  agents: AgentProfile[];
  packages?: Package[];
}) {
  // eslint-disable-next-line react-hooks/purity -- the charts are drawn for the moment the page renders
  const nowMs = Date.now();
  const items = useMemo<MoneyIn[]>(() => {
    const batchById = new Map(batches.map((b) => [b.id, b]));
    const agentRouter = new Map(agents.map((a) => [a.id, a.routerIp ?? null]));
    return [
      ...sales.map((s) => {
        const batch = s.voucher.batchId ? batchById.get(s.voucher.batchId) : undefined;
        const routerIp = (batch?.routerIps?.length === 1 ? batch.routerIps[0] : null) ?? agentRouter.get(s.voucher.agentId) ?? null;
        return { ms: saleTimeMs(s.voucher), amount: s.amount, routerIp, kind: "voucher" as const };
      }),
      ...pppoe.map((p) => ({ ...p, kind: "pppoe" as const })),
    ];
  }, [sales, pppoe, batches, agents]);
  const usage = useUsage(routers.map((r) => r.ip));

  return (
    <section id="insights" className="mb-5 scroll-mt-20 space-y-5" data-testid="revenue-insights">
      <div className="grid gap-5 xl:grid-cols-2">
        <RevenueRangeCard items={items} nowMs={nowMs} />
        <UsageWeekCard usage={usage} nowMs={nowMs} />
      </div>
      <DailyRevenueCard items={items} nowMs={nowMs} />
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <MonthlyUsageCard usage={usage} nowMs={nowMs} />
        <BandwidthCard usage={usage} nowMs={nowMs} />
      </div>
      <PeakHoursCard usage={usage} nowMs={nowMs} />
      <div id="breakdowns" className="scroll-mt-20">
        <Breakdowns vouchers={vouchers} batches={batches} sales={sales} items={items} routers={routers} />
      </div>
    </section>
  );
}
