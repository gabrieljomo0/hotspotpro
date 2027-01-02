"use client";

// Revenue → Reports: every sale on the system in one report. One date picker (today, yesterday, this / last week,
// this / last month, a day, a month, a range, …) and site / router / agent filters drive every figure, chart and table.
// A sale is a used voucher (walk-in or online); giveaways and free trials are counted apart, not as money.

import { isPaidSale, wasUsed } from "@/components/dashboard/shared/sale";
import { useMemo, useState, type ReactNode } from "react";
import { Download, FileBarChart } from "lucide-react";

import { reportPdf, savePdf, saveTable } from "@/lib/pdf";
import { usePortal } from "@/components/shared/portalView";
import { settingsOf } from "@/components/dashboard/agents/agentSettings";
import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { defaultPeriod, inPeriod, periodLabel, type RevenuePeriod } from "@/components/dashboard/agents/directory/revenuePeriod";
import { RevenuePeriodPicker } from "@/components/dashboard/agents/directory/RevenueFilter";
import { isFreeVoucher, parsePrice, routerIpOf as sharedRouterIpOf, saleAmount, saleTimeMs, sellerOf as sharedSellerOf, sourceOfSale } from "@/components/dashboard/revenue/sales";
import type { AgentSale } from "@/components/agent-portal/salesData";
import { BatchesChart, BreakdownChart, PackagesChart, SalesChannelChart, SharedRevenuePeriod, VouchersChart } from "@/components/dashboard/revenue/PeriodCharts";
import { revenueDate } from "@/components/dashboard/shared/revenueDay";
import { sym } from "@/components/dashboard/shared/currency";
import { PackagePerformance } from "@/components/dashboard/revenue/PackagePerformance";
import { packagePerformance, windowBefore } from "@/components/dashboard/revenue/packageResults";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { DEFAULT_AGENT_ID } from "@/components/dashboard/context/utils";
import { commissionFor } from "@/components/dashboard/agents/commission";
import type { VoucherSource } from "@/components/agent-portal/salesData";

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

/** `after`: more of the report, for the same dates (an agent's own activity). */
export function SalesReport({ after }: { after?: (period: RevenuePeriod) => ReactNode } = {}) {
  // An agent sees the same report of their own sales; money and the PDF by permission.
  const portal = usePortal();
  const seesMoney = !portal || (portal.can("reports.viewFinancial") && portal.can("sales.viewOwn"));
  const mayExport = !portal || portal.can("reports.export");
  const { salesVouchers: vouchers, voucherBatches, packages, agents, routers, businessLocations, agentCollections, agentPayments } = useDashboard();
  const [period, setPeriod] = useState<RevenuePeriod>({ ...defaultPeriod(), kind: "month" });
  const [siteFilter, setSiteFilter] = useState("All");
  const [routerFilter, setRouterFilter] = useState("All");
  const [agentFilter, setAgentFilter] = useState("All");

  const priceOf = useMemo(() => Object.fromEntries(packages.map((p) => [p.name, parsePrice(p.price)])), [packages]);
  const batchById = useMemo(() => new Map(voucherBatches.map((b) => [b.id, b])), [voucherBatches]);
  const agentById = useMemo(() => new Map(agents.map((a) => [a.id, a])), [agents]);
  const routerByIp = useMemo(() => new Map(routers.map((r) => [r.ip, r])), [routers]);
  const siteName = useMemo(() => new Map(businessLocations.map((s) => [s.id, s.name])), [businessLocations]);

  // The shared sales rules (components/dashboard/revenue/sales.ts), so every Revenue page counts the same way.
  const routerIpOf = (v: (typeof vouchers)[number]) => sharedRouterIpOf(v, batchById, agentById);
  const sellerOf = (v: (typeof vouchers)[number]) => sharedSellerOf(v, batchById);
  const sourceOfV = (v: (typeof vouchers)[number]) => sourceOfSale(v, batchById);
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
    if (agentFilter !== "All" && sellerOf(v) !== agentFilter && v.agentId !== agentFilter) return false;
    if (routerFilter === "All" && siteFilter === "All") return true;
    const ip = routerIpOf(v);
    if (routerFilter !== "All") return ip === routerFilter;
    return siteIdOf(ip) === siteFilter;
  });

  const free = isFreeVoucher;
  // Every paid sale (all dates: the charts pick their own bars); the figures and tables use the ones inside the period.
  const sales: AgentSale[] = scoped
    .filter((v) => isPaidSale(v))
    .map((v) => ({ voucher: v, seller: sellerOf(v), amount: saleAmount(v, priceOf), source: sourceOfV(v) }));
  const inside = sales.filter((s) => inPeriod(saleTimeMs(s.voucher), period));
  const total = inside.reduce((sum, s) => sum + s.amount, 0);
  const online = inside.filter((s) => s.voucher.saleType === "Online").reduce((sum, s) => sum + s.amount, 0);
  const made = scoped.filter((v) => inPeriod(v.generatedAtMs, period));
  const freeUsed = scoped.filter((v) => wasUsed(v) && free(v) && inPeriod(saleTimeMs(v), period)).length;

  const agentName = (id: string) => (id === DEFAULT_AGENT_ID && !portal ? "You (owner)" : agentById.get(id)?.name ?? "Unknown agent");
  const isAgent = (id: string) => id !== DEFAULT_AGENT_ID;

  // Walk-in sales split: by agents, and by you.
  const agentSales = inside.filter((s) => s.voucher.saleType !== "Online" && isAgent(s.seller)).reduce((sum, s) => sum + s.amount, 0);
  const ownWalkin = total - online - agentSales;

  // The same length of time just before this period, to compare against.
  const before = windowBefore(period);
  const prev = before
    ? sales.filter((s) => saleTimeMs(s.voucher) >= before.from && saleTimeMs(s.voucher) < before.to).reduce((sum, s) => sum + s.amount, 0)
    : null;
  const change = prev === null ? null : prev === 0 ? (total > 0 ? 100 : 0) : Math.round(((total - prev) / prev) * 100);

  // Agents' sales by where the voucher came from, and their commission. Commission is earned on vouchers they made
  // or you pushed to them, not on ones they bought (they keep that money); "paid" is the payouts you recorded to them.
  type AgentMoney = { id: string; name: string; made: number; bought: number; sent: number; sold: number; total: number; earned: number; paid: number; owed: number };
  const allPaidSales: AgentSale[] = vouchers
    .filter((v) => isPaidSale(v))
    .map((v) => ({ voucher: v, seller: sellerOf(v), amount: saleAmount(v, priceOf), source: sourceOfV(v) }));
  const agentMoney: AgentMoney[] = agents
    .filter((a) => isAgent(a.id) && (agentFilter === "All" || a.id === agentFilter))
    .map((a) => {
      const mine = inside.filter((s) => s.seller === a.id);
      const sum = (src: VoucherSource) => mine.filter((s) => s.source === src).reduce((t, s) => t + s.amount, 0);
      const rate = a.commissionRatePercent ?? 0;
      return {
        id: a.id,
        name: a.name,
        made: sum("made"),
        bought: sum("bought"),
        sent: sum("sent"),
        sold: mine.length,
        total: mine.reduce((t, s) => t + s.amount, 0),
        earned: mine.filter((s) => s.source !== "bought").reduce((t, s) => t + (s.amount * rate) / 100, 0),
        paid: agentPayments.filter((p) => p.agentId === a.id && p.kind === "payout" && inPeriod(p.atMs, period)).reduce((t, p) => t + p.amount, 0),
        // Still to pay is everything earned so far minus everything paid so far (not only this period).
        owed: commissionFor(a.id, rate, allPaidSales, agentPayments).owed,
      };
    })
    .filter((r) => r.sold > 0 || r.paid > 0 || r.owed > 0)
    .sort((x, y) => y.total - x.total);
  const moneyTotal = agentMoney.reduce(
    (t, r) => ({ made: t.made + r.made, bought: t.bought + r.bought, sent: t.sent + r.sent, sold: t.sold + r.sold, total: t.total + r.total, earned: t.earned + r.earned, paid: t.paid + r.paid, owed: t.owed + r.owed }),
    { made: 0, bought: 0, sent: 0, sold: 0, total: 0, earned: 0, paid: 0, owed: 0 },
  );
  const commission = moneyTotal.earned;
  // Every walk-in sale by an agent in this period, newest first (the same sales as the "Agent sales" figure).
  const FROM: Record<VoucherSource, string> = { made: "Made by agent", bought: "Bought by agent", sent: "Pushed by you" };
  const agentSaleRows = inside
    .filter((s) => s.voucher.saleType !== "Online" && isAgent(s.seller))
    .map((s) => {
      const rate = agentById.get(s.seller)?.commissionRatePercent ?? 0;
      return { ...s, when: saleTimeMs(s.voucher), commission: s.source === "bought" ? 0 : (s.amount * rate) / 100 };
    })
    .sort((a, b) => b.when - a.when);
  // Every agent (in the filters) with their walk-in sales, grouped by the router they work on.
  const agentSalesByRouter = (() => {
    const groups = new Map<string, { router: string; agents: { id: string; name: string; sold: number; amount: number }[] }>();
    for (const a of agentChoices) {
      if (!isAgent(a.id) || (agentFilter !== "All" && a.id !== agentFilter)) continue;
      const mine = agentSaleRows.filter((r) => r.seller === a.id);
      const router = a.routerIp ? routerByIp.get(a.routerIp)?.name ?? a.routerIp : "No router";
      const g = groups.get(router) ?? { router, agents: [] };
      g.agents.push({ id: a.id, name: a.name, sold: mine.length, amount: mine.reduce((t, r) => t + r.amount, 0) });
      groups.set(router, g);
    }
    return [...groups.values()]
      .map((g) => ({ ...g, agents: g.agents.sort((x, y) => y.amount - x.amount || y.sold - x.sold) }))
      .sort((x, y) => x.router.localeCompare(y.router));
  })();
  const whenText = (ms: number) =>
    new Date(ms).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
  // Money you collected from agents, and what agents paid from their wallet for vouchers, inside the period.
  const inAgentFilter = (id: string) => agentFilter === "All" || id === agentFilter;
  const collected = agentCollections.filter((c) => inAgentFilter(c.agentId) && inPeriod(c.collectedOnMs, period)).reduce((sum, c) => sum + c.amount, 0);
  const walletPaid = voucherBatches
    .filter((b) => isAgent(b.agentId) && inAgentFilter(b.agentId) && (b.walletCharged ?? 0) > 0 && inPeriod(b.createdAtMs, period))
    .reduce((sum, b) => sum + (b.walletCharged ?? 0), 0);

  // Agent vouchers made in the period: made free, bought from their wallet, or pushed to them by you.
  type StockRow = { name: string; made: number; bought: number; pushed: number; sold: number; left: number; value: number };
  const stockByAgent = new Map<string, StockRow>();
  let ownMade = 0;
  for (const v of made) {
    const holder = sellerOf(v);
    if (!isAgent(holder)) {
      ownMade += 1;
      continue;
    }
    const row = stockByAgent.get(holder) ?? { name: agentName(holder), made: 0, bought: 0, pushed: 0, sold: 0, left: 0, value: 0 };
    if (holder !== v.agentId) row.pushed += 1;
    else if (sourceOfV(v) === "bought") row.bought += 1;
    else row.made += 1;
    if (isPaidSale(v)) {
      row.sold += 1;
      row.value += saleAmount(v, priceOf);
    } else if (v.status === "Available") row.left += 1;
    stockByAgent.set(holder, row);
  }
  const stockRows = [...stockByAgent.values()].sort((a, b) => b.made + b.bought + b.pushed - (a.made + a.bought + a.pushed));
  const stockTotal = stockRows.reduce(
    (t, r) => ({ made: t.made + r.made, bought: t.bought + r.bought, pushed: t.pushed + r.pushed, sold: t.sold + r.sold, left: t.left + r.left, value: t.value + r.value }),
    { made: 0, bought: 0, pushed: 0, sold: 0, left: 0, value: 0 },
  );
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
  const byDay = new Map<string, Row & { ms: number }>();
  const byBatch = new Map<string, Row>();
  for (const s of inside) {
    addTo(byAgent, agentName(s.seller), s);
    addTo(byRouter, routerName(s), s);
    addTo(bySite, siteOf(s), s);
    const batch = s.voucher.batchId ? batchById.get(s.voucher.batchId) : undefined;
    addTo(byBatch, s.voucher.batchId ? `${batch?.reference || batch?.packageName || "Deleted batch"}` : "No batch (online or single)", s);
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
    const name = agentName(sellerOf(v));
    const row = byAgent.get(name) ?? { name, sold: 0, online: 0, walkin: 0, revenue: 0 };
    row.made = (row.made ?? 0) + 1;
    byAgent.set(name, row);
  }
  const days = [...byDay.values()].sort((a, b) => b.ms - a.ms);
  const bestDay = days.reduce<(typeof days)[number] | null>((best, d) => (!best || d.revenue > best.revenue ? d : best), null);
  const label = periodLabel(period);

  // In an agent's dashboard: by agent only with a team, by router and site only with more than one.
  const byWho = !portal || agents.length > 1;
  const byWhere = !portal || routers.length > 1;
  const showCommission = !!portal && !portal.agent.isDefault && settingsOf(portal.agent).allowViewSalesCommission;
  const myCommission = portal ? inside.filter((s) => s.seller === portal.agent.id && s.source !== "bought").reduce((t, s) => t + (s.amount * (portal.agent.commissionRatePercent ?? 0)) / 100, 0) : 0;

  // The whole report as one PDF: the figures on top of the page, then every table.
  function download() {
    const table = (title: string, first: string, rows: Row[]) => ({
      title,
      rows: [
        [first, "Sold", "Online", "Walk-in", "Revenue", "Share"],
        ...rows.map((r) => [r.name, r.sold, r.online.toFixed(2), r.walkin.toFixed(2), r.revenue.toFixed(2), `${total ? Math.round((r.revenue / total) * 100) : 0}%`]),
        ...(rows.length ? [["Total", inside.length, online.toFixed(2), (total - online).toFixed(2), total.toFixed(2), total ? "100%" : "0%"]] : []),
      ],
      total: rows.length > 0,
    });
    const filters = [
      siteFilter !== "All" && `Site: ${siteName.get(siteFilter) ?? siteFilter}`,
      routerFilter !== "All" && `Router: ${routerByIp.get(routerFilter)?.name ?? routerFilter}`,
      agentFilter !== "All" && `Agent: ${agentName(agentFilter)}`,
    ].filter(Boolean);
    savePdf(
      reportPdf("Sales report", [label, ...filters, `Amounts in ${sym()}`].join(" · "), [
        { rows: [
          ["Summary", ""],
          ["Total sales", total.toFixed(2)],
          ["Vouchers sold", inside.length],
          ["Vouchers made", made.length],
          ["Online (Mobile Money)", online.toFixed(2)],
          ...(portal ? [["Walk-in sales", (total - online).toFixed(2)]] : [["Your own walk-in sales", ownWalkin.toFixed(2)], ["Agent sales", agentSales.toFixed(2)], ["Agents' commission", commission.toFixed(2)]]),
          ["Average sale", (inside.length ? total / inside.length : 0).toFixed(2)],
          ...(prev === null ? [] : [["The period before", prev.toFixed(2)], ["Change", `${change}%`]]),
          ...(bestDay ? [[`Best day: ${bestDay.name}`, bestDay.revenue.toFixed(2)]] : []),
        ] },
        table("Day by day", "Day", days),
        ...(byWho ? [table("By agent", "Agent", sorted(byAgent).filter((r) => r.sold > 0))] : []),
        ...(byWhere ? [table("By router", "Router", sorted(byRouter)), table("By site", "Site", sorted(bySite))] : []),
        table("By batch", "Batch", sorted(byBatch)),
      ]),
      `sales-report-${ymd(new Date())}`,
    );
  }

  function agentSalesPdf() {
    saveTable(`agent-sales-${ymd(new Date())}`, "Agent sales", [
      ["Date", "Agent", "Voucher", "Package", "Where it came from", "Router", "Amount", "Commission"],
      ...agentSaleRows.map((r) => [whenText(r.when), agentName(r.seller), r.voucher.code, r.voucher.packageName, FROM[r.source], routerName(r), r.amount.toFixed(2), r.commission.toFixed(2)]),
    ], `${label} · Amounts in ${sym()}`);
  }

  // Everything about agents, together: their figures, sales & commission, the sales list and their vouchers.
  const agentParts = (
    <>
      <div id="agents" className="mb-5 scroll-mt-20" data-testid="report-agents-row">
        <h3 className="mb-2 text-sm font-bold uppercase tracking-wide text-muted">Agents</h3>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-5">
          <div className="rounded-2xl border border-line bg-surface px-4 py-3 shadow-sm md:col-span-2" data-testid="report-agent-sales-card">
            <div className="flex items-baseline justify-between gap-2">
              <p className="flex items-center gap-1 text-xs font-semibold text-muted">
                Agent sales
                <InfoTip label="About agent sales">Walk-in sales by your agents in this period, for every agent, grouped by the router they work on.</InfoTip>
              </p>
              <p className="text-[11px] text-muted">
                {agentSaleRows.length.toLocaleString()} voucher{agentSaleRows.length === 1 ? "" : "s"}
              </p>
            </div>
            <p className="mt-0.5 text-xl font-black text-ink" data-testid="report-agent-sales">
              {money(agentSales)}
            </p>
            {agentSalesByRouter.length === 0 ? (
              <p className="mt-2 text-xs text-muted">No agents here yet.</p>
            ) : (
              <div className="mt-2 max-h-48 space-y-2 overflow-auto pr-1">
                {agentSalesByRouter.map((g) => (
                  <div key={g.router}>
                    {agentSalesByRouter.length > 1 && <p className="text-[10px] font-bold uppercase tracking-wide text-faint">{g.router}</p>}
                    <ul className="divide-y divide-line">
                      {g.agents.map((a) => (
                        <li key={a.id} className="flex items-center justify-between gap-3 py-1 text-sm">
                          <span className="truncate font-semibold text-ink">{a.name}</span>
                          <span className="shrink-0 text-ink-2">
                            <span className="text-xs text-muted">{a.sold.toLocaleString()} sold · </span>
                            <span className="font-bold text-ink">{money(a.amount)}</span>
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            )}
          </div>
          <Tile label="Agent commission earned" value={money(commission)} note={`paid ${money(moneyTotal.paid)} · still to pay ${money(moneyTotal.owed)}`} testId="report-commission" />
          <Tile label="Collected from agents" value={money(collected)} note="cash you recorded on agents' pages" testId="report-collected" />
          <Tile label="Paid by agents for vouchers" value={money(walletPaid)} note="from their wallets" testId="report-wallet" />
        </div>
      </div>

        <article className="mb-5 overflow-hidden rounded-2xl border border-line bg-surface shadow-sm" data-testid="report-agent-money">
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line px-4 py-3">
            <h3 className="flex items-center gap-1.5 text-base font-bold text-ink">
              Agent sales &amp; commission
              <InfoTip label="About agent sales and commission">
                What each agent sold in this period, split by where the voucher came from: made by the agent, bought by the agent from their wallet, or
                pushed to them by you. Commission is earned at the agent&apos;s rate on vouchers they made or you pushed, not on ones they bought. Paid is
                what you paid them in this period; Still to pay is everything earned so far minus everything paid so far.
              </InfoTip>
            </h3>
            <p className="text-xs text-muted">{label}</p>
          </div>
          {agentMoney.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-muted">No agent sales or commission in this period.</p>
          ) : (
            <div className="max-h-96 overflow-auto">
              <table className="w-full text-left text-sm">
                <thead className="sticky top-0 bg-soft-2 text-[11px] font-semibold uppercase tracking-wide text-muted">
                  <tr>
                    <th className="px-4 py-2">Agent</th>
                    <th className="px-3 py-2 text-right">From vouchers they made</th>
                    <th className="px-3 py-2 text-right">From vouchers they bought</th>
                    <th className="px-3 py-2 text-right">From vouchers you pushed</th>
                    <th className="px-3 py-2 text-right">Sold</th>
                    <th className="px-3 py-2 text-right">Total sales</th>
                    <th className="px-3 py-2 text-right">Commission earned</th>
                    <th className="px-3 py-2 text-right">Commission paid</th>
                    <th className="px-4 py-2 text-right">Still to pay</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {[...agentMoney, { id: "__all", name: "All agents", ...moneyTotal }].map((r) => (
                    <tr key={r.id} className={r.id === "__all" ? "bg-soft-2 font-bold" : ""}>
                      <td className="px-4 py-2 font-semibold text-ink">{r.name}</td>
                      <td className="px-3 py-2 text-right text-ink-2">{money(r.made)}</td>
                      <td className="px-3 py-2 text-right text-ink-2">{money(r.bought)}</td>
                      <td className="px-3 py-2 text-right text-ink-2">{money(r.sent)}</td>
                      <td className="px-3 py-2 text-right text-ink-2">{r.sold.toLocaleString()}</td>
                      <td className="px-3 py-2 text-right font-bold text-ink">{money(r.total)}</td>
                      <td className="px-3 py-2 text-right text-ink-2">{money(r.earned)}</td>
                      <td className="px-3 py-2 text-right text-ink-2">{money(r.paid)}</td>
                      <td className={`px-4 py-2 text-right font-bold ${r.owed > 0 ? "text-amber-700" : "text-ink"}`}>{money(r.owed)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </article>

        <article className="mb-5 overflow-hidden rounded-2xl border border-line bg-surface shadow-sm" data-testid="report-agent-sales-list">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
            <h3 className="flex items-center gap-1.5 text-base font-bold text-ink">
              Agent sales
              <InfoTip label="About this list">
                Every voucher your agents sold to customers in this period, newest first. Online (Mobile Money) buys are not here, since the customer
                paid you directly. Commission is at the agent&apos;s rate, and nothing on vouchers they bought from their wallet.
              </InfoTip>
            </h3>
            <div className="flex items-center gap-3">
              <p className="text-xs text-muted">
                {agentSaleRows.length.toLocaleString()} sale{agentSaleRows.length === 1 ? "" : "s"} · {money(agentSales)} · {label}
              </p>
              {agentSaleRows.length > 0 && (
                <button type="button" onClick={agentSalesPdf} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 text-xs font-bold text-ink-2 hover:bg-soft print:hidden">
                  <Download size={13} /> PDF
                </button>
              )}
            </div>
          </div>
          {agentSaleRows.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-muted">No agent sales in this period.</p>
          ) : (
            <div className="max-h-96 overflow-auto">
              <table className="w-full text-left text-sm">
                <thead className="sticky top-0 bg-soft-2 text-[11px] font-semibold uppercase tracking-wide text-muted">
                  <tr>
                    <th className="px-4 py-2">Date</th>
                    <th className="px-3 py-2">Agent</th>
                    <th className="px-3 py-2">Voucher</th>
                    <th className="px-3 py-2">Package</th>
                    <th className="px-3 py-2">Where it came from</th>
                    <th className="px-3 py-2">Router</th>
                    <th className="px-3 py-2 text-right">Amount</th>
                    <th className="px-4 py-2 text-right">Commission</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {agentSaleRows.map((r) => (
                    <tr key={r.voucher.code}>
                      <td className="whitespace-nowrap px-4 py-2 text-ink-2">{whenText(r.when)}</td>
                      <td className="px-3 py-2 font-semibold text-ink">{agentName(r.seller)}</td>
                      <td className="px-3 py-2 font-mono text-xs text-ink-2">{r.voucher.code}</td>
                      <td className="px-3 py-2 text-ink-2">{r.voucher.packageName}</td>
                      <td className="px-3 py-2 text-ink-2">{FROM[r.source]}</td>
                      <td className="px-3 py-2 text-ink-2">{routerName(r)}</td>
                      <td className="px-3 py-2 text-right font-bold text-ink">{money(r.amount)}</td>
                      <td className="px-4 py-2 text-right text-ink-2">{money(r.commission)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </article>

        <article className="mb-5 overflow-hidden rounded-2xl border border-line bg-surface shadow-sm" data-testid="report-agent-vouchers">
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line px-4 py-3">
            <h3 className="flex items-center gap-1.5 text-base font-bold text-ink">
              Agent vouchers
              <InfoTip label="About agent vouchers">
                Vouchers made in this period for each agent: made by the agent for free, bought by the agent from their wallet, or pushed to them by you.
                Sold and Left show where those vouchers stand now.
              </InfoTip>
            </h3>
            <p className="text-xs text-muted">
              {label}
              {ownMade ? ` · you made ${ownMade.toLocaleString()} yourself` : ""}
            </p>
          </div>
          {stockRows.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-muted">No agent vouchers made in this period.</p>
          ) : (
            <div className="max-h-96 overflow-auto">
              <table className="w-full text-left text-sm">
                <thead className="sticky top-0 bg-soft-2 text-[11px] font-semibold uppercase tracking-wide text-muted">
                  <tr>
                    <th className="px-4 py-2">Agent</th>
                    <th className="px-3 py-2 text-right">Made by agent</th>
                    <th className="px-3 py-2 text-right">Bought by agent</th>
                    <th className="px-3 py-2 text-right">Pushed by you</th>
                    <th className="px-3 py-2 text-right">Total</th>
                    <th className="px-3 py-2 text-right">Sold</th>
                    <th className="px-3 py-2 text-right">Left</th>
                    <th className="px-4 py-2 text-right">Sales value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {[...stockRows, { name: "All agents", ...stockTotal }].map((r, i) => (
                    <tr key={r.name} className={i === stockRows.length ? "bg-soft-2 font-bold" : ""}>
                      <td className="px-4 py-2 font-semibold text-ink">{r.name}</td>
                      <td className="px-3 py-2 text-right text-ink-2">{r.made.toLocaleString()}</td>
                      <td className="px-3 py-2 text-right text-ink-2">{r.bought.toLocaleString()}</td>
                      <td className="px-3 py-2 text-right text-ink-2">{r.pushed.toLocaleString()}</td>
                      <td className="px-3 py-2 text-right text-ink">{(r.made + r.bought + r.pushed).toLocaleString()}</td>
                      <td className="px-3 py-2 text-right text-ink-2">{r.sold.toLocaleString()}</td>
                      <td className="px-3 py-2 text-right text-ink-2">{r.left.toLocaleString()}</td>
                      <td className="px-4 py-2 text-right font-bold text-ink">{money(r.value)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </article>
    </>
  );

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
          <p className="mt-1 text-sm text-muted">{portal ? "Every sale you made, by voucher, package and batch." : "Every sale on the system: agents, vouchers, routers and sites."} {label}.</p>
        </div>
        <div className="ml-auto flex flex-col items-end gap-2 print:hidden">
          {mayExport && seesMoney && <div className="flex flex-wrap justify-end gap-2">
          <button type="button" onClick={download} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line bg-surface px-3 text-xs font-bold text-ink-2 hover:bg-soft">
            <Download size={14} /> Download PDF
          </button>
          </div>}
          <RevenuePeriodPicker period={period} onChange={setPeriod} testId="report-period" align="end" />
        </div>
      </div>

      {(byWho || byWhere) && <div className="mb-5 flex flex-wrap items-center gap-2 print:hidden">
        {byWhere && <select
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
        </select>}
        {byWhere && <select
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
        </select>}
        {byWho && <select aria-label="Agent" value={agentFilter} onChange={(e) => setAgentFilter(e.target.value)} className={select}>
          <option value="All">All agents</option>
          {agentChoices.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>}
      </div>}

          <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4">
        {seesMoney && <Tile label="Total sales" value={money(total)} note={label} testId="report-total" />}
        <Tile label="Vouchers sold" value={inside.length.toLocaleString()} note={`${made.length.toLocaleString()} made in this period`} testId="report-sold" />
        {seesMoney && <>
        <Tile label="Online (Mobile Money)" value={money(online)} testId="report-online" />
        <Tile label={portal ? "Walk-in sales" : "Your own walk-in sales"} value={money(portal ? total - online : ownWalkin)} testId="report-own" />
        {showCommission && <Tile label="Your commission" value={money(myCommission)} note={`${portal!.agent.commissionRatePercent ?? 0}% of what you sold`} testId="report-my-commission" />}
        <Tile label="Average sale" value={money(inside.length ? total / inside.length : 0)} note={freeUsed ? `${freeUsed} giveaway / free trial used` : undefined} testId="report-average" />
        <Tile
          label="Compared with the period before"
          value={change === null ? "—" : `${change > 0 ? "+" : ""}${change}%`}
          note={prev === null ? "not for All time" : `${money(prev)} before`}
          testId="report-change"
        />
        <Tile label="Best day" value={bestDay ? money(bestDay.revenue) : "—"} note={bestDay?.name} testId="report-best-day" />
        </>}
      </div>

      {!portal && agentParts}

      <SharedRevenuePeriod.Provider value={period}>
        <div className="mb-5 grid gap-4 xl:grid-cols-2">
          {seesMoney && <SalesChannelChart sales={sales} />}
          <VouchersChart vouchers={scoped} />
          {seesMoney && byWho && <BreakdownChart id="report-agents" title="Agents" subtitle="Sales by each agent." sales={sales} nameOf={(s) => agentName(s.seller)} />}
          {seesMoney && byWhere && <BreakdownChart id="report-routers" title="Routers" subtitle="Sales on each router." sales={sales} nameOf={routerName} />}
          {seesMoney && byWhere && <BreakdownChart id="report-sites" title="Sites" subtitle="Sales at each site." sales={sales} nameOf={siteOf} />}
          {seesMoney && <PackagesChart sales={sales} />}
          {seesMoney && <BatchesChart sales={sales} batches={voucherBatches} />}
        </div>
      </SharedRevenuePeriod.Provider>

      {seesMoney && <PackagePerformance
        rows={packagePerformance({ packages, vouchers: scoped, sales, period, filtered: siteFilter !== "All" || routerFilter !== "All" || agentFilter !== "All" })}
        label={label}
      />}

      {seesMoney && <div className="mb-5 grid gap-4 xl:grid-cols-2">
        {byWho && <SalesTable title="By agent" first="Agent" rows={sorted(byAgent)} total={total} showMade testId="report-table-agents" />}
        {byWhere && <SalesTable title="By router" first="Router" rows={sorted(byRouter)} total={total} testId="report-table-routers" />}
        {byWhere && <SalesTable title="By site" first="Site" rows={sorted(bySite)} total={total} testId="report-table-sites" />}
        <SalesTable title="By batch" first="Batch" rows={sorted(byBatch)} total={total} testId="report-table-batches" />
      </div>}

      {seesMoney && <SalesTable title="Day by day" first="Day" rows={days} total={total} testId="report-table-days" />}
      {after?.(period)}
    </section>
  );
}
