"use client";

// Agent -> Reports: everything this agent did in a period, in one list. Sales, vouchers they made,
// bought from their wallet or got from the admin, wallet top-ups, payouts and cash handed to the admin.
// Small totals on top, then the activity list with filters, Download CSV and Print.

import { sym } from "@/components/dashboard/shared/currency";
import { use, useMemo, useState } from "react";
import { Download, Printer, Search } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { AgentPortalPage } from "@/components/agent-portal/AgentPortalPage";
import { getAgentSales, type VoucherSource } from "@/components/agent-portal/salesData";
import { maskCode, useShowVoucherCodes } from "@/components/agent-portal/codeVisibility";
import { saleTimeMs } from "@/components/dashboard/agents/agentLedger";
import { settingsOf } from "@/components/dashboard/agents/agentSettings";
import { RevenuePeriodPicker } from "@/components/dashboard/agents/directory/RevenueFilter";
import { defaultPeriod, inPeriod, periodLabel, type RevenuePeriod } from "@/components/dashboard/agents/directory/revenuePeriod";
import type { AgentProfile } from "@/components/dashboard/shared/types";

type Kind = "sale" | "made" | "bought" | "received" | "topup" | "payout" | "paid";
type Row = { id: string; at: number; kind: Kind; details: string; amount: number | null; commission?: number; count?: number };

const KIND: Record<Kind, string> = {
  sale: "Sale",
  made: "Vouchers made",
  bought: "Vouchers bought",
  received: "Vouchers from admin",
  topup: "Wallet top-up",
  payout: "Paid to you",
  paid: "Cash to admin",
};
const FILTERS: { key: "all" | "sales" | "stock" | "money"; label: string; kinds: Kind[] }[] = [
  { key: "all", label: "All", kinds: ["sale", "made", "bought", "received", "topup", "payout", "paid"] },
  { key: "sales", label: "Sales", kinds: ["sale"] },
  { key: "stock", label: "Vouchers in", kinds: ["made", "bought", "received"] },
  { key: "money", label: "Money", kinds: ["topup", "payout", "paid"] },
];
const FROM: Record<VoucherSource, string> = { made: "made by you", bought: "bought from your wallet", sent: "sent by the admin" };
const money = (v: number) => `${sym()} ${(Math.round(v * 100) / 100).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
const whenText = (ms: number) => new Date(ms).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const PAGE = 50;

function downloadCsv(filename: string, rows: string[][]) {
  const csv = rows.map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(",")).join("\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function Tile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-xl border border-line bg-surface px-4 py-3">
      <p className="text-xs font-semibold text-muted">{label}</p>
      <p className="mt-1 text-xl font-black text-ink">{value}</p>
      {hint && <p className="text-[11px] text-faint">{hint}</p>}
    </div>
  );
}

function ReportBody({ agent }: { agent: AgentProfile }) {
  const { salesVouchers: vouchers, voucherBatches, packages, agents, agentPayments, agentCollections } = useDashboard();
  const showCodes = useShowVoucherCodes();
  const [period, setPeriod] = useState<RevenuePeriod>({ ...defaultPeriod(), kind: "month" });
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["key"]>("all");
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(PAGE);

  const canMoney = agent.permissions["reports.viewFinancial"] === "Allowed";
  const canExport = agent.permissions["reports.export"] === "Allowed";
  const canSales = agent.permissions["sales.viewOwn"] === "Allowed";
  const showCommission = canMoney && settingsOf(agent).allowViewSalesCommission;
  const rate = agent.commissionRatePercent ?? 0;
  const code = (c: string) => (showCodes ? c : maskCode(c));

  // Every activity of this agent's, newest first (real records only).
  const all = useMemo<Row[]>(() => {
    const rows: Row[] = [];
    if (canSales) {
      for (const s of getAgentSales(agent, agents, vouchers, voucherBatches, packages).filter((x) => x.seller === agent.id)) {
        rows.push({
          id: `s-${s.voucher.code}`,
          at: saleTimeMs(s.voucher),
          kind: "sale",
          details: `${code(s.voucher.code)} · ${s.voucher.packageName} · ${s.voucher.saleType === "Online" ? "paid online" : "cash"}, ${FROM[s.source]}${s.voucher.redeemerPhone ? ` · ${s.voucher.redeemerPhone}` : ""}`,
          amount: s.amount,
          commission: s.source !== "bought" ? (s.amount * rate) / 100 : 0,
        });
      }
    }
    for (const b of voucherBatches) {
      const mine = b.agentId === agent.id;
      const toMe = !mine && (b.assignedAgentIds ?? []).includes(agent.id);
      if (!mine && !toMe) continue;
      const bought = mine && (b.walletCharged ?? 0) > 0;
      rows.push({
        id: `b-${b.id}`,
        at: b.createdAtMs || Date.parse(b.createdAt) || 0,
        kind: toMe ? "received" : bought ? "bought" : "made",
        details: `${b.count.toLocaleString()} × ${b.packageName}${b.reference ? ` · batch ${b.reference}` : ""}${b.isGiveaway ? " · giveaway" : ""}`,
        amount: bought ? (b.walletCharged ?? 0) : null,
        count: b.count,
      });
    }
    for (const p of agentPayments.filter((x) => x.agentId === agent.id)) {
      rows.push({ id: `p-${p.id}`, at: p.atMs, kind: p.kind === "topup" ? "topup" : "payout", details: [p.method, p.reference, p.note].filter(Boolean).join(" · ") || "—", amount: p.amount });
    }
    for (const c of agentCollections.filter((x) => x.agentId === agent.id)) {
      rows.push({ id: `c-${c.id}`, at: c.collectedOnMs, kind: "paid", details: [c.method, c.reference, c.note].filter(Boolean).join(" · ") || "—", amount: c.amount });
    }
    // A record with no usable date can't be placed in a period, so it is left out.
    return rows.filter((r) => Number.isFinite(r.at) && r.at > 0).sort((a, b) => b.at - a.at);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agent, agents, vouchers, voucherBatches, packages, agentPayments, agentCollections, canSales, rate, showCodes]);

  const inRange = all.filter((r) => inPeriod(r.at, period));
  const kinds = FILTERS.find((f) => f.key === filter)!.kinds;
  const q = query.trim().toLowerCase();
  const rows = inRange.filter((r) => kinds.includes(r.kind) && (!q || `${KIND[r.kind]} ${r.details}`.toLowerCase().includes(q)));

  const sum = (k: Kind) => inRange.filter((r) => r.kind === k).reduce((t, r) => t + (r.amount ?? 0), 0);
  const count = (k: Kind) => inRange.filter((r) => r.kind === k).length;
  const sales = count("sale");
  const commission = inRange.reduce((t, r) => t + (r.commission ?? 0), 0);
  const vouchersIn = inRange.filter((r) => r.kind === "made" || r.kind === "bought" || r.kind === "received").reduce((t, r) => t + (r.count ?? 0), 0);
  const pLabel = periodLabel(period);

  function exportCsv() {
    downloadCsv(`agent-report-${agent.id}.csv`, [
      ["Date", "Activity", "Details", ...(canMoney ? [`Amount (${sym()})`] : []), ...(showCommission ? [`Commission (${sym()})`] : [])],
      ...rows.map((r) => [
        whenText(r.at),
        KIND[r.kind],
        r.details,
        ...(canMoney ? [r.amount == null ? "" : String(r.amount)] : []),
        ...(showCommission ? [r.commission ? String(Math.round(r.commission * 100) / 100) : ""] : []),
      ]),
    ]);
  }

  const button = "inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-2 text-sm font-semibold text-ink hover:bg-soft";
  return (
    <section data-testid="agent-report">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-3xl font-black tracking-tight text-ink md:text-4xl">Reports</h1>
          <p className="mt-1 text-sm text-muted">Everything you did: sales, vouchers in, and money. {pLabel}.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <RevenuePeriodPicker period={period} onChange={(p) => { setPeriod(p); setShown(PAGE); }} testId="agent-report-period" />
          {canExport && <button type="button" onClick={exportCsv} className={button}><Download size={15} /> Download CSV</button>}
          <button type="button" onClick={() => window.print()} className={button}><Printer size={15} /> Print</button>
        </div>
      </div>

      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6" data-testid="agent-report-tiles">
        {canSales && <Tile label="Sales" value={sales.toLocaleString()} hint={canMoney ? money(sum("sale")) : "vouchers sold"} />}
        {showCommission && <Tile label="Commission" value={money(commission)} hint={`${rate}% of sales`} />}
        <Tile label="Vouchers in" value={vouchersIn.toLocaleString()} hint="made, bought or sent to you" />
        {canMoney && <Tile label="Bought from wallet" value={money(sum("bought"))} hint={`${count("bought")} batch${count("bought") === 1 ? "" : "es"}`} />}
        {canMoney && <Tile label="Wallet top-ups" value={money(sum("topup"))} hint={`${count("topup")} top-up${count("topup") === 1 ? "" : "s"}`} />}
        {canMoney && <Tile label="Cash to admin" value={money(sum("paid"))} hint={count("payout") ? `${money(sum("payout"))} paid to you` : undefined} />}
      </div>

      <article className="overflow-hidden rounded-2xl border border-line bg-surface">
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3 print:hidden">
          <div className="flex gap-1 rounded-lg bg-soft p-1">
            {FILTERS.map((f) => {
              const n = inRange.filter((r) => f.kinds.includes(r.kind)).length;
              return (
                <button key={f.key} type="button" data-testid={`report-filter-${f.key}`} aria-pressed={filter === f.key} onClick={() => { setFilter(f.key); setShown(PAGE); }} className={`rounded-md px-3 py-1 text-xs font-semibold ${filter === f.key ? "bg-surface text-ink shadow-sm ring-1 ring-line" : "text-muted"}`}>
                  {f.label} ({n})
                </button>
              );
            })}
          </div>
          <div className="relative ml-auto w-full sm:w-64">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
            <input value={query} onChange={(e) => { setQuery(e.target.value); setShown(PAGE); }} placeholder="Search code, package, phone" className="h-9 w-full rounded-lg border border-line-strong bg-surface pl-8 pr-3 text-sm outline-none focus:border-focus" />
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm" data-testid="agent-report-rows">
            <thead className="bg-soft text-xs font-semibold text-muted">
              <tr>
                <th className="px-4 py-2">Date</th>
                <th className="px-4 py-2">Activity</th>
                <th className="px-4 py-2">Details</th>
                {canMoney && <th className="px-4 py-2 text-right">Amount</th>}
                {showCommission && <th className="px-4 py-2 text-right">Commission</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-line-soft">
              {rows.slice(0, shown).map((r) => (
                <tr key={r.id}>
                  <td className="whitespace-nowrap px-4 py-2.5 text-ink-2">{whenText(r.at)}</td>
                  <td className="whitespace-nowrap px-4 py-2.5 font-semibold text-ink">{KIND[r.kind]}</td>
                  <td className="px-4 py-2.5 text-ink-2">{r.details}</td>
                  {canMoney && <td className="whitespace-nowrap px-4 py-2.5 text-right font-bold text-ink">{r.amount == null ? "—" : money(r.amount)}</td>}
                  {showCommission && <td className="whitespace-nowrap px-4 py-2.5 text-right text-ink-2">{r.commission ? money(r.commission) : "—"}</td>}
                </tr>
              ))}
              {rows.length === 0 && (
                <tr><td colSpan={5} className="px-4 py-10 text-center text-faint">Nothing in this period.</td></tr>
              )}
            </tbody>
          </table>
        </div>
        {rows.length > shown && (
          <div className="border-t border-line-soft px-4 py-3 text-center print:hidden">
            <button type="button" onClick={() => setShown((n) => n + PAGE)} className="text-sm font-semibold text-ink hover:underline">
              Show more ({rows.length - shown} left)
            </button>
          </div>
        )}
      </article>
    </section>
  );
}

export default function AgentReportsPage({ params }: { params: Promise<{ agentId: string }> }) {
  const { agentId } = use(params);
  return <AgentPortalPage agentId={agentId} permissionKey="reports.view" featureLabel="Reports" render={(agent) => <ReportBody agent={agent} />} />;
}
