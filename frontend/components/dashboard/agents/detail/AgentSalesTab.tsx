"use client";

// Admin → Agent → Sales. One date filter (presets or a custom range) drives the whole tab:
//   1. key figures, 2. sales over time + where sales came from,
//   3. a breakdown you can switch between package / batch / router,
//   4. one voucher table (sold in the period, unsold stock, or everything) with search,
//      filters, paging and CSV export.
// Stock figures (given, remaining) are "right now"; sales figures follow the date filter.

import { useMemo, useState } from "react";
import { RevenuePeriodPicker } from "@/components/dashboard/agents/directory/RevenueFilter";
import { CalendarDays, Download, HandCoins, Printer, Search } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { saleTimeMs } from "@/components/dashboard/agents/agentLedger";
import { defaultPeriod, inPeriod, periodLabel, type RevenuePeriod } from "@/components/dashboard/agents/directory/revenuePeriod";
import { sym } from "@/components/dashboard/shared/currency";
import type { Voucher, VoucherBatch } from "@/components/dashboard/shared/types";
import { sourceOf, trendWithUnit, type AgentSale, type VoucherSource } from "@/components/agent-portal/salesData";
import { SOURCE_INFO } from "@/components/agent-portal/SalesAccount";
import { originPlaces, originText, type Origin } from "@/components/dashboard/agents/voucherOrigin";

const SOURCES: VoucherSource[] = ["made", "bought", "sent"];
const SOURCE_ORDER: VoucherSource[] = ["sent", "made", "bought"];
const SOURCE_COLOR: Record<VoucherSource, string> = { made: "#2563eb", bought: "#16a34a", sent: "#7c3aed" };
const SOURCE_NOTE: Record<VoucherSource, string> = {
  sent: "vouchers pushed to them; they pay after selling",
  made: "vouchers they created without paying first",
  bought: "already paid for from their wallet",
};
const PAGE = 10;

const money = (n: number) => `${sym()} ${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0);
const when = (ms: number) =>
  new Date(ms).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

const CARD = "overflow-hidden rounded-2xl border border-line bg-surface";
const FIELD = "h-9 rounded-lg border border-line-strong bg-surface px-3 text-sm text-ink outline-none focus:border-focus";
const BTN = "inline-flex h-9 items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3 text-sm font-semibold text-ink-2 hover:bg-soft";

function downloadCsv(name: string, rows: Array<Array<string | number>>) {
  const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

function Segmented<T extends string>({ value, options, onChange, testId }: { value: T; options: Array<{ value: T; label: string }>; onChange: (v: T) => void; testId?: string }) {
  return (
    <div className="inline-flex flex-wrap gap-0.5 rounded-lg bg-soft p-0.5" data-testid={testId}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          aria-pressed={value === o.value}
          className={`rounded-md px-2.5 py-1 text-xs font-semibold transition ${value === o.value ? "bg-surface text-ink shadow-sm ring-1 ring-line" : "text-muted hover:text-ink"}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

type Row = { voucher: Voucher; source: VoucherSource; price: number; soldMs: number | null };

export function AgentSalesTab({
  agentId,
  agentName,
  sales,
  held,
  batches,
  routers,
  priceByPackage,
  rate,
  onReprint,
  onCollect,
  originOf,
  moneyCards = [],
  vouchersSummary,
}: {
  agentId: string;
  agentName: string;
  /** Every sale this agent made (all time). */
  sales: AgentSale[];
  /** Every voucher this agent holds or held: made, bought or sent. */
  held: Voucher[];
  batches: VoucherBatch[];
  routers: Array<{ ip: string; name: string }>;
  priceByPackage: Record<string, number>;
  rate: number;
  onReprint?: () => void;
  onCollect?: () => void;
  /** Who pushed a voucher to this agent (admin, site or router). */
  originOf?: (v: Voucher) => Origin | undefined;
  /** Wallet and commission figures, shown in the same row as the sales figures. */
  moneyCards?: MoneyCard[];
  /** The voucher counts (Unused, In use, Used, Expired) for the picked dates. */
  vouchersSummary?: (period: RevenuePeriod) => React.ReactNode;
}) {
  const SOURCE_TITLE: Record<VoucherSource, string> = { sent: "Pushed vouchers", made: `Created by ${agentName}`, bought: `Bought by ${agentName}` };
  const [period, setPeriod] = useState<RevenuePeriod>(() => {
    const now = new Date();
    return { ...defaultPeriod(), kind: "all", from: ymd(new Date(now.getFullYear(), now.getMonth(), 1)), to: ymd(now) };
  });
  const [breakdown, setBreakdown] = useState<"package" | "batch" | "router">("package");
  const [view, setView] = useState<"sold" | "unsold" | "all">("sold");
  const [source, setSource] = useState<"all" | VoucherSource>("all");
  const [pkg, setPkg] = useState("all");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);

  const batchById = useMemo(() => new Map(batches.map((b) => [b.id, b])), [batches]);
  const customBad = period.kind === "range" && (!period.from || !period.to || period.from > period.to);
  const inside = useMemo(
    () => (customBad ? [] : sales.filter((s) => inPeriod(saleTimeMs(s.voucher), period))),
    [sales, period, customBad],
  );

  // --- Key figures ---
  const total = inside.reduce((sum, s) => sum + s.amount, 0);
  const count = inside.length;
  const available = held.filter((v) => v.status === "Available").length;
  const soldEver = held.filter((v) => v.status === "Used").length;
  const expiredNow = held.filter((v) => v.status === "Expired").length;

  // --- Trend ---
  const trend = customBad ? { unit: "day" as const, points: [] } : trendWithUnit(sales, period);
  const stacked = trend.points.map((p) => {
    const row: Record<string, number | string> = { label: p.label, made: 0, bought: 0, sent: 0, count: p.count };
    inside.forEach((s) => {
      const t = saleTimeMs(s.voucher);
      if (t >= p.startMs && t < p.endMs) row[s.source] = Math.round(((row[s.source] as number) + s.amount) * 100) / 100;
    });
    return row;
  });

  // --- Each source: stock right now and sales in the period ---
  const sourceCards = SOURCES.map((src) => {
    const stock = held.filter((v) => sourceOf(v, agentId, batchById) === src);
    const sold = inside.filter((s) => s.source === src);
    return {
      src,
      had: stock.length,
      unsold: stock.filter((v) => v.status === "Available").length,
      soldEver: stock.filter((v) => v.status === "Used").length,
      expired: stock.filter((v) => v.status === "Expired").length,
      unsoldValue: stock.filter((v) => v.status === "Available").reduce((sum, v) => sum + (priceByPackage[v.packageName] ?? 0), 0),
      count: sold.length,
      total: sold.reduce((sum, x) => sum + x.amount, 0),
    };
  });

  // --- Breakdown (sales follow the period; given/remaining are stock now) ---
  const breakdownRows = useMemo(() => {
    const soldIn = new Map<string, { sold: number; value: number; latest: number }>();
    const bump = (key: string, s: AgentSale) => {
      const r = soldIn.get(key) ?? { sold: 0, value: 0, latest: 0 };
      r.sold += 1;
      r.value += s.amount;
      r.latest = Math.max(r.latest, saleTimeMs(s.voucher));
      soldIn.set(key, r);
    };
    if (breakdown === "router") {
      inside.forEach((s) => {
        const ips = s.voucher.batchId ? batchById.get(s.voucher.batchId)?.routerIps ?? [] : [];
        if (ips.length === 0) bump("__none__", s);
        ips.forEach((ip) => bump(ip, s));
      });
      return [...soldIn.entries()]
        .map(([key, r]) => ({
          key,
          name: key === "__none__" ? "No router (not in a batch)" : (routers.find((x) => x.ip === key)?.name.split(" (")[0] ?? key),
          sub: r.latest ? `Last sale ${when(r.latest)}` : "",
          given: null as number | null,
          remaining: null as number | null,
          ...r,
        }))
        .sort((a, b) => b.value - a.value);
    }
    const keyOf = (v: Voucher) => (breakdown === "package" ? v.packageName : v.batchId && batchById.has(v.batchId) ? v.batchId : "__none__");
    inside.forEach((s) => bump(keyOf(s.voucher), s));
    const stockBy = new Map<string, { given: number; remaining: number }>();
    held.forEach((v) => {
      const k = keyOf(v);
      const r = stockBy.get(k) ?? { given: 0, remaining: 0 };
      r.given += 1;
      if (v.status === "Available") r.remaining += 1;
      stockBy.set(k, r);
    });
    return [...new Set([...stockBy.keys(), ...soldIn.keys()])]
      .map((key) => {
        const b = breakdown === "batch" && key !== "__none__" ? batchById.get(key) : undefined;
        const s = soldIn.get(key) ?? { sold: 0, value: 0, latest: 0 };
        return {
          key,
          name: breakdown === "package" ? key : key === "__none__" ? "No batch" : (b?.reference ?? key),
          sub: b ? b.packageName : "",
          given: stockBy.get(key)?.given ?? 0,
          remaining: stockBy.get(key)?.remaining ?? 0,
          ...s,
        };
      })
      .sort((a, b) => b.value - a.value || (b.given ?? 0) - (a.given ?? 0));
  }, [breakdown, inside, held, batchById, routers]);
  const maxValue = Math.max(0, ...breakdownRows.map((r) => r.value));

  // --- Voucher table ---
  const packages = useMemo(() => [...new Set(held.map((v) => v.packageName))].sort(), [held]);
  const rows: Row[] = useMemo(() => {
    const base: Row[] =
      view === "sold"
        ? inside.map((s) => ({ voucher: s.voucher, source: s.source, price: s.amount, soldMs: saleTimeMs(s.voucher) }))
        : held
            .filter((v) => view === "all" || v.status === "Available")
            .map((v) => ({
              voucher: v,
              source: sourceOf(v, agentId, batchById),
              price: priceByPackage[v.packageName] ?? 0,
              soldMs: v.status === "Used" ? saleTimeMs(v) : null,
            }));
    const q = query.trim().toLowerCase();
    return base
      .filter(
        (r) =>
          (source === "all" || r.source === source) &&
          (pkg === "all" || r.voucher.packageName === pkg) &&
          (!q || r.voucher.code.toLowerCase().includes(q) || (r.voucher.redeemerPhone ?? "").includes(q)),
      )
      .sort((a, b) => (b.soldMs ?? b.voucher.generatedAtMs) - (a.soldMs ?? a.voucher.generatedAtMs));
  }, [view, inside, held, agentId, batchById, priceByPackage, query, source, pkg]);
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const current = Math.min(page, pages - 1);
  const shown = rows.slice(current * PAGE, current * PAGE + PAGE);
  const rowsTotal = rows.reduce((sum, r) => sum + r.price, 0);

  const resetPage = <T,>(fn: (v: T) => void) => (v: T) => {
    fn(v);
    setPage(0);
  };
  const slug = agentName.toLowerCase().replace(/[^a-z0-9]+/g, "-");

  function exportTable() {
    downloadCsv(`${slug}-vouchers-${view}.csv`, [
      ["Voucher Code", "Package", "Source", "Status", "Sale Type", `Price (${sym()})`, `Commission (${sym()})`, "Sold To", "Sold", "Made"],
      ...rows.map((r) => [
        r.voucher.code,
        r.voucher.packageName,
        originText(r.source, agentName, originOf?.(r.voucher)),
        r.voucher.status,
        r.voucher.saleType,
        r.price.toFixed(2),
        r.soldMs ? ((r.price * rate) / 100).toFixed(2) : "",
        r.voucher.redeemerPhone ?? "",
        r.soldMs ? when(r.soldMs) : "",
        r.voucher.generatedAt,
      ]),
    ]);
  }

  function exportSummary() {
    downloadCsv(`${slug}-sales-summary.csv`, [
      ["Agent", agentName],
      ["Period", periodLabel(period)],
      [`Sales (${sym()})`, total.toFixed(2)],
      ["Vouchers sold", count],
      [`Commission ${rate}% (${sym()})`, ((total * rate) / 100).toFixed(2)],
      ["Unsold vouchers now", available],
      [],
      [breakdown === "package" ? "Package" : breakdown === "batch" ? "Batch" : "Router", "Given", "Sold", "Remaining", `Value (${sym()})`],
      ...breakdownRows.map((r) => [r.name, r.given ?? "", r.sold, r.remaining ?? "", r.value.toFixed(2)]),
    ]);
  }

  return (
    <div className="space-y-4" data-testid="agent-sales-tab">
      {/* Toolbar: date filter + actions */}
      <div className={`${CARD} flex flex-wrap items-center justify-between gap-3 px-4 py-3`}>
        <div className="flex flex-wrap items-center gap-2">
          <CalendarDays size={15} className="text-faint" />
          <RevenuePeriodPicker
            period={period}
            onChange={(next) => {
              setPeriod(next);
              setPage(0);
            }}
            testId="sales-period"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={exportSummary} className={BTN} data-testid="sales-export-summary">
            <Download size={14} /> Export report
          </button>
          {onReprint && available > 0 && (
            <button type="button" onClick={onReprint} className={BTN}>
              <Printer size={14} /> Reprint unsold
            </button>
          )}
          {onCollect && (
            <button type="button" onClick={onCollect} className={BTN}>
              <HandCoins size={14} /> Record collection
            </button>
          )}
        </div>
      </div>
      {customBad && <p className="text-xs font-semibold text-red-600">Pick a start and end date (start on or before end).</p>}

      {/* Key figures */}
      <div className={`grid grid-cols-2 gap-3 md:grid-cols-3 ${moneyCards.length >= 3 ? "xl:grid-cols-6" : ""}`} data-testid="overview-figures">
        <Kpi label="Sales" value={money(total)} note={`${count} voucher${count === 1 ? "" : "s"} · ${periodLabel(period)}`} testId="kpi-sales" strong />
        <Kpi label="Average sale" value={money(count ? total / count : 0)} note={count ? `${new Set(inside.map((s) => s.voucher.packageName)).size} package(s) sold` : "No sales in this period"} />
        <Kpi label="Unsold now" value={String(available)} note={`${soldEver} of ${held.length} sold so far (${pct(soldEver, held.length)}%)${expiredNow ? ` · ${expiredNow} expired` : ""}`} testId="kpi-unsold" />
        {moneyCards.map((c) => (
          <Kpi key={c.label} label={c.label} value={c.value} note={c.note} testId={c.testId} accent="#10b981" />
        ))}
      </div>

      {/* Sales over time, split by where the vouchers came from */}
      {vouchersSummary && !customBad && (
        <section className={`${CARD} p-4`} style={{ borderTop: "4px solid #3b82f6" }} data-testid="overview-vouchers">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-sm font-bold text-ink">Vouchers</h3>
            <p className="text-xs text-muted">Vouchers they got · {periodLabel(period)} · where each one is now</p>
          </div>
          {vouchersSummary(period)}
        </section>
      )}

      <article className={CARD} style={{ borderTop: "4px solid #f59e0b" }}>
        <Head title="Sales over time" note={`By ${trend.unit} · ${periodLabel(period)} · split by where the vouchers came from`} />
        {count === 0 ? (
          <Empty>No sales in this period.</Empty>
        ) : (
          <div className="px-3 pb-3 pt-4" data-testid="sales-trend">
            <div className="mb-2 flex flex-wrap gap-4 px-2 text-xs text-ink-2" aria-label="Legend">
              {SOURCES.map((src) => (
                <span key={src} className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm" style={{ background: SOURCE_COLOR[src] }} />
                  {SOURCE_TITLE[src]}
                </span>
              ))}
            </div>
            <div className="h-[240px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={stacked} margin={{ left: -12, right: 4 }}>
                  <CartesianGrid vertical={false} stroke="var(--hp-line)" strokeDasharray="3 3" />
                  <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: "var(--hp-muted)" }} minTickGap={12} />
                  <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: "var(--hp-muted)" }} width={48} />
                  <Tooltip cursor={{ fill: "var(--hp-soft)" }} formatter={(value, name) => [money(Number(value)), SOURCE_TITLE[name as VoucherSource] ?? String(name)]} />
                  {SOURCES.map((src, i) => (
                    <Bar key={src} dataKey={src} stackId="s" fill={SOURCE_COLOR[src]} stroke="var(--hp-surface, #fff)" strokeWidth={1} radius={i === SOURCES.length - 1 ? [4, 4, 0, 0] : [0, 0, 0, 0]} maxBarSize={36} />
                  ))}
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}
      </article>

      {/* One card per source: what they had, sold, and what is left */}
      <div className="grid gap-4 lg:grid-cols-3" data-testid="sales-sources">
        {[...sourceCards].sort((a, b) => SOURCE_ORDER.indexOf(a.src) - SOURCE_ORDER.indexOf(b.src)).map((c) => (
          <article key={c.src} className={CARD} data-testid={`source-${c.src}`}>
            <div className="flex items-center gap-2 border-b border-line-soft px-5 py-3">
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: SOURCE_COLOR[c.src] }} />
              <h3 className="text-sm font-bold text-ink">{SOURCE_TITLE[c.src]}</h3>
              <span className="ml-auto text-xs text-muted">{pct(c.total, total)}% of sales</span>
            </div>
            <div className="px-5 py-4">
              <p className="text-xs text-muted">Revenue · {periodLabel(period)}</p>
              <p className="text-2xl font-black text-ink">{money(c.total)}</p>
              <p className="text-xs text-muted">{c.count} sold · {SOURCE_NOTE[c.src]}</p>
              <div className="mt-3 h-14" aria-hidden>
                {c.count > 0 && (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={stacked} margin={{ left: 0, right: 0, top: 2, bottom: 0 }}>
                      <Bar dataKey={c.src} fill={SOURCE_COLOR[c.src]} radius={[2, 2, 0, 0]} maxBarSize={14} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
              <dl className="mt-3 grid grid-cols-4 gap-2 border-t border-line-soft pt-3 text-center">
                {[
                  ["Had", c.had],
                  ["Sold", c.soldEver],
                  ["Unsold", c.unsold],
                  ["Expired", c.expired],
                ].map(([label, value]) => (
                  <div key={label as string}>
                    <dt className="text-[11px] text-muted">{label}</dt>
                    <dd className="text-sm font-bold text-ink">{value}</dd>
                  </div>
                ))}
              </dl>
              {c.unsold > 0 && <p className="mt-2 text-xs text-muted">{money(c.unsoldValue)} of unsold vouchers still to sell.</p>}
            </div>
          </article>
        ))}
      </div>

      {/* Breakdown */}
      <article className={CARD} style={{ borderTop: "4px solid #8b5cf6" }} data-testid="sales-breakdown">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line-soft px-5 py-3">
          <div>
            <h3 className="text-sm font-bold text-ink">Breakdown</h3>
            <p className="text-xs text-muted">Sold and value follow the date filter; given and remaining are stock right now.</p>
          </div>
          <Segmented
            testId="breakdown-by"
            value={breakdown}
            options={[
              { value: "package", label: "By package" },
              { value: "batch", label: "By batch" },
              { value: "router", label: "By router" },
            ]}
            onChange={setBreakdown}
          />
        </div>
        {breakdownRows.length === 0 ? (
          <Empty>{breakdown === "router" ? "No sales on any router in this period." : "No vouchers yet."}</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-muted">
                <tr>
                  <th className="px-5 py-2.5 font-semibold">{breakdown === "package" ? "Package" : breakdown === "batch" ? "Batch" : "Router"}</th>
                  {breakdown !== "router" && <th className="px-3 py-2.5 text-right font-semibold">Given</th>}
                  <th className="px-3 py-2.5 text-right font-semibold">Sold</th>
                  {breakdown !== "router" && <th className="px-3 py-2.5 text-right font-semibold">Remaining</th>}
                  <th className="w-[30%] px-5 py-2.5 text-right font-semibold">Sales value</th>
                </tr>
              </thead>
              <tbody>
                {breakdownRows.map((r) => (
                  <tr key={r.key} className="border-t border-line-soft">
                    <td className="px-5 py-2.5">
                      <p className="font-semibold text-ink">{r.name}</p>
                      {r.sub && <p className="text-xs text-faint">{r.sub}</p>}
                    </td>
                    {breakdown !== "router" && <td className="px-3 py-2.5 text-right tabular-nums text-ink-2">{r.given}</td>}
                    <td className="px-3 py-2.5 text-right tabular-nums text-ink-2">{r.sold}</td>
                    {breakdown !== "router" && <td className="px-3 py-2.5 text-right tabular-nums text-ink-2">{r.remaining}</td>}
                    <td className="px-5 py-2.5">
                      <div className="flex items-center justify-end gap-3">
                        <span className="hidden h-1.5 w-24 overflow-hidden rounded-full bg-soft sm:block" aria-hidden>
                          <span className="block h-full rounded-full bg-[var(--hp-chart)]" style={{ width: `${maxValue ? (r.value / maxValue) * 100 : 0}%` }} />
                        </span>
                        <span className="w-24 text-right font-semibold tabular-nums text-ink">{money(r.value)}</span>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </article>

      {/* Vouchers */}
      <article className={CARD} style={{ borderTop: "4px solid #64748b" }} data-testid="sales-vouchers">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line-soft px-5 py-3">
          <div>
            <h3 className="text-sm font-bold text-ink">Vouchers</h3>
            <p className="text-xs text-muted">
              {view === "sold" ? `Sold · ${periodLabel(period)}` : view === "unsold" ? "Not sold yet (stock right now)" : "Every voucher this agent has, any status"}
            </p>
          </div>
          <Segmented
            testId="voucher-view"
            value={view}
            options={[
              { value: "sold", label: `Sold (${count})` },
              { value: "unsold", label: `Unsold (${available})` },
              { value: "all", label: `All (${held.length})` },
            ]}
            onChange={resetPage(setView)}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 border-b border-line-soft px-5 py-3">
          <label className="relative min-w-[180px] flex-1 sm:flex-none">
            <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-faint" />
            <input
              data-testid="voucher-search"
              value={query}
              onChange={(e) => resetPage(setQuery)(e.target.value)}
              placeholder="Search code or phone"
              className={`${FIELD} w-full pl-8`}
            />
          </label>
          <select data-testid="voucher-source" value={source} onChange={(e) => resetPage(setSource)(e.target.value as "all" | VoucherSource)} className={FIELD}>
            <option value="all">All sources</option>
            {SOURCES.map((s) => (
              <option key={s} value={s}>{SOURCE_TITLE[s]}</option>
            ))}
          </select>
          <select value={pkg} onChange={(e) => resetPage(setPkg)(e.target.value)} className={FIELD}>
            <option value="all">All packages</option>
            {packages.map((p) => (
              <option key={p} value={p}>{p}</option>
            ))}
          </select>
          <span className="ml-auto text-xs text-muted" data-testid="voucher-count">
            {rows.length} voucher{rows.length === 1 ? "" : "s"} · {money(rowsTotal)}
          </span>
          <button type="button" onClick={exportTable} className={BTN} disabled={rows.length === 0}>
            <Download size={14} /> CSV
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-muted">
              <tr>
                <th className="px-5 py-2.5 font-semibold">Code</th>
                <th className="px-3 py-2.5 font-semibold">Package</th>
                <th className="px-3 py-2.5 font-semibold">Source</th>
                <th className="px-3 py-2.5 font-semibold">Status</th>
                <th className="px-3 py-2.5 font-semibold">{view === "unsold" ? "Made" : "Sold"}</th>
                <th className="px-5 py-2.5 text-right font-semibold">Price</th>
              </tr>
            </thead>
            <tbody data-testid="voucher-rows">
              {shown.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-5 py-8 text-center text-sm text-faint">Nothing matches.</td>
                </tr>
              )}
              {shown.map((r) => (
                <tr key={r.voucher.code} className="border-t border-line-soft">
                  <td className="px-5 py-2.5 font-mono font-semibold text-ink">{r.voucher.code}</td>
                  <td className="px-3 py-2.5 text-ink-2">{r.voucher.packageName}</td>
                  <td className="px-3 py-2.5">
                    <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ${SOURCE_INFO[r.source].chip}`}>{originText(r.source, agentName, originOf?.(r.voucher))}</span>
                    {r.source === "sent" && originPlaces(originOf?.(r.voucher)) && <span className="mt-0.5 block text-[11px] text-faint">{originPlaces(originOf?.(r.voucher))}</span>}
                  </td>
                  <td className="px-3 py-2.5">
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                        r.voucher.status === "Available" ? "bg-emerald-100 text-emerald-700" : r.voucher.status === "Used" ? "bg-slate-200 text-slate-700" : "bg-red-100 text-red-700"
                      }`}
                    >
                      {r.voucher.status === "Used" ? "Sold" : r.voucher.status}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-muted">
                    {view === "unsold" || !r.soldMs ? r.voucher.generatedAt : when(r.soldMs)}
                    {r.soldMs && r.voucher.redeemerPhone ? <span className="block text-xs text-faint">{r.voucher.redeemerPhone}</span> : null}
                  </td>
                  <td className="px-5 py-2.5 text-right font-semibold tabular-nums text-ink">{money(r.price)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {pages > 1 && (
          <div className="flex items-center justify-between border-t border-line-soft px-5 py-2.5 text-xs text-muted">
            <span>
              {current * PAGE + 1}–{Math.min(rows.length, current * PAGE + PAGE)} of {rows.length}
            </span>
            <div className="flex gap-1.5">
              <button type="button" className={BTN} disabled={current === 0} onClick={() => setPage(current - 1)}>Previous</button>
              <button type="button" className={BTN} disabled={current >= pages - 1} onClick={() => setPage(current + 1)} data-testid="voucher-next">Next</button>
            </div>
          </div>
        )}
      </article>
    </div>
  );
}

export type MoneyCard = { label: string; value: string; note?: React.ReactNode; testId?: string };

function Kpi({ label, value, note, testId, strong, accent = "#f59e0b" }: { label: string; value: string; note?: React.ReactNode; testId?: string; strong?: boolean; accent?: string }) {
  return (
    <div className={`rounded-2xl border p-4 ${strong ? "border-primary/40 bg-primary/10" : "border-line bg-surface"}`} style={{ borderLeft: `4px solid ${accent}` }}>
      <p className="text-xs font-semibold text-muted">{label}</p>
      <p className="mt-1 text-xl font-black tabular-nums text-ink" data-testid={testId}>{value}</p>
      {note && <div className="mt-0.5 text-xs text-faint">{note}</div>}
    </div>
  );
}

function Head({ title, note }: { title: string; note: string }) {
  return (
    <div className="border-b border-line-soft px-5 py-3">
      <h3 className="text-sm font-bold text-ink">{title}</h3>
      <p className="text-xs text-muted">{note}</p>
    </div>
  );
}

function Empty({ children }: { children: string }) {
  return <p className="px-5 py-10 text-center text-sm text-faint">{children}</p>;
}
