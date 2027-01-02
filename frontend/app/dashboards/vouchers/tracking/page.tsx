"use client";

// Voucher report: per batch, how many are left to sell, used and expired, and the money made.
// Filter by when the batch was made and search by batch, package, site or router. Download as PDF.

import { SideSwitch, useHolderName, useVoucherSide } from "@/components/dashboard/vouchers/voucherSide";
import { Suspense, useState } from "react";
import Link from "@/components/shared/AppLink";
import { Download, Search } from "lucide-react";

import { saveTable } from "@/lib/pdf";
import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { money } from "@/components/dashboard/shared/currency";
import { PeriodPicker, newPeriod, selBounds, type PeriodSel } from "@/components/dashboard/routers/detail/PeriodPicker";
import { computeBatchSales } from "@/components/dashboard/vouchers/batchSales";

export default function VoucherTrackingPage() {
  return <Suspense fallback={null}><VoucherReport /></Suspense>;
}

function VoucherReport() {
  const { side, agentId, vouchers, batches: voucherBatches, allAgents, counts, open } = useVoucherSide();
  const { holderOf, holders, nameOf } = useHolderName();
  const theirs = side === "agents";
  const agentIds = [...new Set(allAgents.vouchers.flatMap(holders))];
  const { routers, businessLocations, showToast } = useDashboard();
  const [period, setPeriod] = useState<PeriodSel>(() => newPeriod("all"));
  const [nowMs] = useState(() => Date.now());
  const created = selBounds(period, nowMs, 0);
  const [query, setQuery] = useState("");

  const routerNames = (ips: string[]) => ips.map((ip) => routers.find((r) => r.ip === ip)?.name.split(" (")[0] ?? ip);
  // A batch covering every router of one site is shown as that site.
  function whereFor(ips: string[]) {
    const site = businessLocations.find((s) => {
      const siteIps = routers.filter((r) => r.siteId === s.id).map((r) => r.ip);
      return siteIps.length > 0 && siteIps.length === ips.length && siteIps.every((ip) => ips.includes(ip));
    });
    if (site) return site.name;
    const names = routerNames(ips);
    return names.length > 1 ? `${names[0]} +${names.length - 1}` : names[0] ?? "—";
  }

  const rows = voucherBatches
    .filter((b) => !b.hiddenFromAdmin)
    .filter((b) => period.id === "all" || (b.createdAtMs >= created.start && b.createdAtMs < created.end))
    .map((b) => ({ batch: b, sales: computeBatchSales(b, vouchers), where: whereFor(b.routerIps), agent: theirs ? holderOf(vouchers.find((v) => v.batchId === b.id)) : "" }))
    .filter(({ batch, where, agent }) => {
      if (!query) return true;
      const q = query.toLowerCase();
      return (
        batch.reference.toLowerCase().includes(q) ||
        batch.packageName.toLowerCase().includes(q) ||
        where.toLowerCase().includes(q) ||
        agent.toLowerCase().includes(q) ||
        routerNames(batch.routerIps).some((n) => n.toLowerCase().includes(q))
      );
    });

  const totals = rows.reduce(
    (t, { sales }) => ({
      total: t.total + sales.total,
      used: t.used + sales.sold,
      expired: t.expired + sales.expired,
      left: t.left + sales.available,
      revenue: t.revenue + sales.revenue,
    }),
    { total: 0, used: 0, expired: 0, left: 0, revenue: 0 },
  );

  function downloadPdf() {
    saveTable(`voucher-report-${new Date(nowMs).toISOString().slice(0, 10)}`, theirs ? `Agent vouchers${agentId ? `: ${nameOf(agentId)}` : ""}` : "Voucher report", [
      ["Batch", ...(theirs ? ["Agent"] : []), "Package", "Where", "Created", "Total", "Left", "Used", "Expired", "Used %", "Sales"],
      ...rows.map(({ batch, sales, where, agent }) => [batch.reference, ...(theirs ? [agent] : []), batch.packageName, where, batch.createdAt, sales.total, sales.available, sales.sold, sales.expired, sales.sellThrough, sales.revenue.toFixed(2)]),
      ["Total", ...(theirs ? [""] : []), "", "", "", totals.total, totals.left, totals.used, totals.expired, "", totals.revenue.toFixed(2)],
    ], `${rows.length} batch${rows.length === 1 ? "" : "es"}`, true);
    showToast(`Report downloaded (${rows.length} batch${rows.length === 1 ? "" : "es"}).`);
  }

  const tiles = [
    { label: "Left to sell", value: totals.left, dot: "#16a34a", info: "Vouchers not used yet. They can still be sold." },
    { label: "Used", value: totals.used, dot: "#2563eb", info: "Vouchers a customer has signed in with." },
    { label: "Expired", value: totals.expired, dot: "#dc2626", info: "Vouchers whose time or data ran out, or that were ended." },
    { label: "Sales", value: money(totals.revenue), dot: "var(--hp-ink-2)", info: "Money from the used vouchers in these batches. Giveaways are not counted." },
  ];

  return (
    <section className="w-full">
      <SideSwitch side={side} counts={counts} onOpen={(to) => open(to)} />

      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
            <input
              aria-label="Search batches"
              data-testid="report-search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search batch, package, site or router"
              className="h-9 w-64 rounded-lg border border-line bg-surface pl-8 pr-3 text-sm outline-none focus:border-focus"
            />
          </div>
          {theirs && (
            <select aria-label="Agent" data-testid="report-agent" value={agentId} onChange={(e) => open("agents", e.target.value)} className="h-9 rounded-lg border border-line bg-surface px-2.5 text-sm font-medium text-ink-2 outline-none focus:border-focus">
              <option value="">All agents</option>
              {agentIds.map((id) => <option key={id} value={id}>{nameOf(id)}</option>)}
            </select>
          )}
          <InfoTip label="About the report">
            Every voucher batch with how many are left, used and expired, and the money made. Pick a period on the right and search by
            batch, package, site or router.
          </InfoTip>
        </div>
        <PeriodPicker value={period} onChange={setPeriod} nowMs={nowMs} align="end" testId="tracking-period" inline />
      </div>

      <div className="mb-4 grid grid-cols-2 gap-2 lg:grid-cols-4" data-testid="report-tiles">
        {tiles.map((t) => (
          <div key={t.label} className="rounded-xl border border-line bg-surface px-3 py-2.5">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-muted">
              <span className="h-2 w-2 rounded-full" style={{ background: t.dot }} />
              {t.label}
              <InfoTip label={`About ${t.label.toLowerCase()}`}>{t.info}</InfoTip>
            </span>
            <span className="mt-0.5 block text-2xl font-black tabular-nums text-ink">{t.value}</span>
          </div>
        ))}
      </div>

      <article className="overflow-hidden rounded-2xl border border-line bg-surface" data-testid="report-table">
        <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-2.5">
          <span className="text-sm font-bold text-ink">
            {rows.length} batch{rows.length === 1 ? "" : "es"} · {totals.total} vouchers
          </span>
          <button
            type="button"
            data-testid="report-download"
            onClick={downloadPdf}
            disabled={rows.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink-2 hover:bg-soft disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Download size={14} />
            Download PDF
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="bg-soft/50 text-xs text-muted">
              <tr>
                <th className="px-4 py-2.5 font-semibold">Batch</th>
                <th className="px-3 py-2.5 font-semibold">Where</th>
                <th className="px-3 py-2.5 font-semibold">Created</th>
                <th className="px-3 py-2.5 font-semibold">Used</th>
                <th className="px-3 py-2.5 font-semibold">Left</th>
                <th className="px-3 py-2.5 font-semibold">Expired</th>
                <th className="px-3 py-2.5 text-right font-semibold">Sales</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line-soft">
              {rows.map(({ batch, sales, where, agent }) => {
                const pct = sales.total > 0 ? Math.round((sales.sold / sales.total) * 100) : 0;
                return (
                  <tr key={batch.id} className="hover:bg-soft/40">
                    <td className="px-4 py-2.5">
                      <Link href={`/dashboards/vouchers/batch/${batch.id}`} className="font-semibold text-ink hover:underline">
                        {batch.reference}
                      </Link>
                      <span className="block text-xs text-faint">{batch.packageName}{agent && ` · ${agent}`}</span>
                    </td>
                    <td className="px-3 py-2.5 text-xs text-ink-2" title={routerNames(batch.routerIps).join(", ")}>
                      {where}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-xs text-muted">{batch.createdAt}</td>
                    <td className="px-3 py-2.5">
                      <div className="flex items-center gap-2">
                        <div className="h-1.5 w-20 overflow-hidden rounded-full bg-soft">
                          <div className="h-full rounded-full bg-[#2563eb]" style={{ width: `${pct}%` }} />
                        </div>
                        <span className="text-xs font-semibold tabular-nums text-ink-2">
                          {sales.sold}/{sales.total}
                        </span>
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-xs font-semibold tabular-nums text-ink-2">{sales.available}</td>
                    <td className="px-3 py-2.5 text-xs font-semibold tabular-nums text-ink-2">{sales.expired}</td>
                    <td className="px-3 py-2.5 text-right font-semibold tabular-nums text-ink">{money(sales.revenue)}</td>
                  </tr>
                );
              })}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-sm text-faint">
                    No batches in this period.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </article>
    </section>
  );
}
