"use client";

// Revenue → Reports: every sale on the system in one report. One date picker (today, yesterday, this / last week,
// this / last month, a day, a month, a range, …) and site / router / agent filters drive every figure, chart and table.
// A sale is a used voucher (walk-in or online); giveaways and free trials are counted apart, not as money.

import { useMemo, useState } from "react";
import { Download, FileBarChart, Printer } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { defaultPeriod, inPeriod, periodLabel, type RevenuePeriod } from "@/components/dashboard/agents/directory/revenuePeriod";
import { RevenuePeriodPicker } from "@/components/dashboard/agents/directory/RevenueFilter";
import { saleTimeMs } from "@/components/dashboard/agents/agentLedger";
import type { AgentSale } from "@/components/agent-portal/salesData";
import { BreakdownChart, PackagesChart, SalesChannelChart, SharedRevenuePeriod, VouchersChart } from "@/components/dashboard/revenue/PeriodCharts";
import { revenueDate } from "@/components/dashboard/shared/revenueDay";
import { sym } from "@/components/dashboard/shared/currency";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";

const price = (p: string) => {
  const n = Number(p.replace(/[^0-9.]/g, ""));
  return Number.isFinite(n) ? n : 0;
};
const money = (v: number) => `${sym()} ${(Math.round(v * 100) / 100).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

type Row = { name: string; sold: number; online: number; walkin: number; revenue: number; made?: number };

function addTo(map: Map<string, Row>, name: string, sale: AgentSale) {
  const row = map.get(name) ?? { name, sold: 0, online: 0, walkin: 0, revenue: 0 };
  row.sold += 1;
  row.revenue += sale.amount;
  if (sale.voucher.saleType === "Online") row.online += sale.amount;
  else row.walkin += sale.amount;
  map.set(name, row);
}
const sorted = (map: Map<string, Row>) => [...map.values()].sort((a, b) => b.revenue - a.revenue || b.sold - a.sold);

function Tile({ label, value, note, testId }: { label: string; value: string; note?: string; testId: string }) {
  return (
    <div className="rounded-2xl border border-line bg-surface px-4 py-3 shadow-sm">
      <p className="text-xs font-semibold text-muted">{label}</p>
      <p className="mt-0.5 text-xl font-black text-ink" data-testid={testId}>
        {value}
      </p>
      {note && <p className="text-[11px] text-muted">{note}</p>}
    </div>
  );
}

function SalesTable({ title, rows, total, first, showMade, testId }: { title: string; rows: Row[]; total: number; first: string; showMade?: boolean; testId: string }) {
  return (
    <article className="overflow-hidden rounded-2xl border border-line bg-surface shadow-sm" data-testid={testId}>
      <h3 className="border-b border-line px-4 py-3 text-base font-bold text-ink">{title}</h3>
      {rows.length === 0 ? (
        <p className="px-4 py-8 text-center text-sm text-muted">No sales in this period.</p>
      ) : (
        <div className="max-h-80 overflow-auto">
          <table className="w-full text-left text-sm">
            <thead className="sticky top-0 bg-soft-2 text-[11px] font-semibold uppercase tracking-wide text-muted">
              <tr>
                <th className="px-4 py-2">{first}</th>
                {showMade && <th className="px-3 py-2 text-right">Made</th>}
                <th className="px-3 py-2 text-right">Sold</th>
                <th className="px-3 py-2 text-right">Online</th>
                <th className="px-3 py-2 text-right">Walk-in</th>
                <th className="px-4 py-2 text-right">Revenue</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((r) => (
                <tr key={r.name}>
                  <td className="px-4 py-2 font-semibold text-ink">{r.name}</td>
                  {showMade && <td className="px-3 py-2 text-right text-ink-2">{(r.made ?? 0).toLocaleString()}</td>}
                  <td className="px-3 py-2 text-right text-ink-2">{r.sold.toLocaleString()}</td>
                  <td className="px-3 py-2 text-right text-ink-2">{money(r.online)}</td>
                  <td className="px-3 py-2 text-right text-ink-2">{money(r.walkin)}</td>
                  <td className="px-4 py-2 text-right font-bold text-ink">
                    {money(r.revenue)} <span className="text-[11px] font-normal text-muted">{total ? Math.round((r.revenue / total) * 100) : 0}%</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </article>
  );
}

export default function SalesReportPage() {
  const { vouchers, voucherBatches, packages, agents, routers, businessLocations } = useDashboard();
  const [period, setPeriod] = useState<RevenuePeriod>({ ...defaultPeriod(), kind: "month" });
  const [siteFilter, setSiteFilter] = useState("All");
  const [routerFilter, setRouterFilter] = useState("All");
  const [agentFilter, setAgentFilter] = useState("All");

  const priceOf = useMemo(() => Object.fromEntries(packages.map((p) => [p.name, price(p.price)])), [packages]);
  const batchById = useMemo(() => new Map(voucherBatches.map((b) => [b.id, b])), [voucherBatches]);
  const agentById = useMemo(() => new Map(agents.map((a) => [a.id, a])), [agents]);
  const routerByIp = useMemo(() => new Map(routers.map((r) => [r.ip, r])), [routers]);
  const siteName = useMemo(() => new Map(businessLocations.map((s) => [s.id, s.name])), [businessLocations]);

  // Which router a voucher belongs to: its batch's router when there is one, else the router of the agent who sold it
  // (online buys go to the router's own default agent).
  function routerIpOf(v: (typeof vouchers)[number]): string | null {
    const ips = v.batchId ? batchById.get(v.batchId)?.routerIps ?? [] : [];
    if (ips.length === 1) return ips[0];
    return agentById.get(v.agentId)?.routerIp ?? ips[0] ?? null;
  }
  const siteIdOf = (ip: string | null) => (ip ? routerByIp.get(ip)?.siteId ?? null : null);

  const routerChoices = siteFilter === "All" ? routers : routers.filter((r) => r.siteId === siteFilter);
  const agentChoices =
    routerFilter !== "All"
      ? agents.filter((a) => a.routerIp === routerFilter)
      : siteFilter !== "All"
        ? agents.filter((a) => a.routerIp && siteIdOf(a.routerIp) === siteFilter)
        : agents;

  // The vouchers inside the site / router / agent filter.
  const scoped = vouchers.filter((v) => {
    if (agentFilter !== "All" && v.agentId !== agentFilter) return false;
    if (routerFilter === "All" && siteFilter === "All") return true;
    const ip = routerIpOf(v);
    if (routerFilter !== "All") return ip === routerFilter;
    return siteIdOf(ip) === siteFilter;
  });

  const free = (v: (typeof vouchers)[number]) => v.saleType === "Giveaway" || v.saleType === "Free Trial";
  // Every paid sale (all dates: the charts pick their own bars); the figures and tables use the ones inside the period.
  const sales: AgentSale[] = scoped
    .filter((v) => v.status === "Used" && !free(v))
    .map((v) => ({ voucher: v, seller: v.agentId, amount: priceOf[v.packageName] ?? 0, source: "made" as const }));
  const inside = sales.filter((s) => inPeriod(saleTimeMs(s.voucher), period));
  const total = inside.reduce((sum, s) => sum + s.amount, 0);
  const online = inside.filter((s) => s.voucher.saleType === "Online").reduce((sum, s) => sum + s.amount, 0);
  const made = scoped.filter((v) => inPeriod(v.generatedAtMs, period));
  const freeUsed = scoped.filter((v) => v.status === "Used" && free(v) && inPeriod(saleTimeMs(v), period)).length;

  const agentName = (id: string) => agentById.get(id)?.name ?? "Unknown agent";
  const routerName = (s: AgentSale) => {
    const ip = routerIpOf(s.voucher);
    return ip ? routerByIp.get(ip)?.name ?? ip : "No router";
  };
  const siteOf = (s: AgentSale) => {
    const id = siteIdOf(routerIpOf(s.voucher));
    return id ? siteName.get(id) ?? "Unnamed site" : "No site";
  };

  const byAgent = new Map<string, Row>();
  const byRouter = new Map<string, Row>();
  const bySite = new Map<string, Row>();
  const byPackage = new Map<string, Row>();
  const byDay = new Map<string, Row & { ms: number }>();
  for (const s of inside) {
    addTo(byAgent, agentName(s.voucher.agentId), s);
    addTo(byRouter, routerName(s), s);
    addTo(bySite, siteOf(s), s);
    addTo(byPackage, s.voucher.packageName || "Unknown", s);
    const d = revenueDate(saleTimeMs(s.voucher));
    const key = ymd(d);
    const day = byDay.get(key) ?? { name: d.toLocaleDateString("en-GB", { weekday: "short", day: "2-digit", month: "short", year: "numeric" }), sold: 0, online: 0, walkin: 0, revenue: 0, ms: d.getTime() };
    day.sold += 1;
    day.revenue += s.amount;
    if (s.voucher.saleType === "Online") day.online += s.amount;
    else day.walkin += s.amount;
    byDay.set(key, day);
  }
  // Vouchers made in the period, per agent (the agent table shows it).
  for (const v of made) {
    const name = agentName(v.agentId);
    const row = byAgent.get(name) ?? { name, sold: 0, online: 0, walkin: 0, revenue: 0 };
    row.made = (row.made ?? 0) + 1;
    byAgent.set(name, row);
  }
  const days = [...byDay.values()].sort((a, b) => b.ms - a.ms);
  const label = periodLabel(period);

  function csv() {
    const lines = [["Date", "Vouchers sold", "Online", "Walk-in", "Revenue"].join(",")];
    for (const d of days) lines.push([`"${d.name}"`, d.sold, d.online.toFixed(2), d.walkin.toFixed(2), d.revenue.toFixed(2)].join(","));
    lines.push(["Total", inside.length, online.toFixed(2), (total - online).toFixed(2), total.toFixed(2)].join(","));
    const url = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `sales-report-${ymd(new Date())}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const select = "h-9 rounded-lg border border-line bg-surface px-2.5 text-xs font-semibold text-ink-2 outline-none focus:border-focus";

  return (
    <section className="w-full">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-3xl font-bold tracking-tight md:text-4xl">
            <FileBarChart size={28} /> Sales report
            <InfoTip label="What counts as a sale">
              A sale is a voucher that was used: bought online with Mobile Money, or sold by you or an agent (walk-in). Its value is the price of its
              package. Giveaways and free trials are counted apart and add no money. A sale belongs to the router its voucher was made for (else the
              agent&apos;s router) and that router&apos;s site.
            </InfoTip>
          </h2>
          <p className="mt-1 text-sm text-muted">Every sale on the system: agents, vouchers, routers and sites. {label}.</p>
        </div>
        <div className="flex gap-2 print:hidden">
          <button type="button" onClick={csv} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line bg-surface px-3 text-xs font-bold text-ink-2 hover:bg-soft">
            <Download size={14} /> Download CSV
          </button>
          <button type="button" onClick={() => window.print()} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line bg-surface px-3 text-xs font-bold text-ink-2 hover:bg-soft">
            <Printer size={14} /> Print
          </button>
        </div>
      </div>

      <div className="mb-5 flex flex-wrap items-center gap-2 print:hidden">
        <RevenuePeriodPicker period={period} onChange={setPeriod} testId="report-period" />
        <select
          aria-label="Site"
          value={siteFilter}
          onChange={(e) => {
            setSiteFilter(e.target.value);
            setRouterFilter("All");
            setAgentFilter("All");
          }}
          className={select}
        >
          <option value="All">All sites</option>
          {businessLocations.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        <select
          aria-label="Router"
          value={routerFilter}
          onChange={(e) => {
            setRouterFilter(e.target.value);
            setAgentFilter("All");
          }}
          className={select}
        >
          <option value="All">All routers</option>
          {routerChoices.map((r) => (
            <option key={r.ip} value={r.ip}>
              {r.name}
            </option>
          ))}
        </select>
        <select aria-label="Agent" value={agentFilter} onChange={(e) => setAgentFilter(e.target.value)} className={select}>
          <option value="All">All agents</option>
          {agentChoices.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      </div>

      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Tile label="Total sales" value={money(total)} note={label} testId="report-total" />
        <Tile label="Vouchers sold" value={inside.length.toLocaleString()} testId="report-sold" />
        <Tile label="Online (Mobile Money)" value={money(online)} testId="report-online" />
        <Tile label="Walk-in (you and agents)" value={money(total - online)} testId="report-walkin" />
        <Tile label="Vouchers made" value={made.length.toLocaleString()} note="generated in this period" testId="report-made" />
        <Tile label="Average sale" value={money(inside.length ? total / inside.length : 0)} note={freeUsed ? `${freeUsed} giveaway / free trial used` : undefined} testId="report-average" />
      </div>

      <SharedRevenuePeriod.Provider value={period}>
        <div className="mb-5 grid gap-4 xl:grid-cols-2">
          <SalesChannelChart sales={sales} />
          <VouchersChart vouchers={scoped} />
          <BreakdownChart id="report-agents" title="Agents" subtitle="Sales by each agent." sales={sales} nameOf={(s) => agentName(s.voucher.agentId)} />
          <BreakdownChart id="report-routers" title="Routers" subtitle="Sales on each router." sales={sales} nameOf={routerName} />
          <BreakdownChart id="report-sites" title="Sites" subtitle="Sales at each site." sales={sales} nameOf={siteOf} />
          <PackagesChart sales={sales} />
        </div>
      </SharedRevenuePeriod.Provider>

      <div className="mb-5 grid gap-4 xl:grid-cols-2">
        <SalesTable title="By agent" first="Agent" rows={sorted(byAgent)} total={total} showMade testId="report-table-agents" />
        <SalesTable title="By router" first="Router" rows={sorted(byRouter)} total={total} testId="report-table-routers" />
        <SalesTable title="By site" first="Site" rows={sorted(bySite)} total={total} testId="report-table-sites" />
        <SalesTable title="By package" first="Package" rows={sorted(byPackage)} total={total} testId="report-table-packages" />
      </div>

      <SalesTable title="Day by day" first="Day" rows={days} total={total} testId="report-table-days" />
    </section>
  );
}
