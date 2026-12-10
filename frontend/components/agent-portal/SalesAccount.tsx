"use client";

// An agent's full sales account for a period: total sales from ALL their vouchers (made, bought or
// sent by the admin), how that total splits by where the vouchers came from, key figures (average
// sale, commission, what they paid for bought vouchers, best day) and their voucher stock right now.
// Used on the agent's own Sales page and on the admin's Agent → Sales tab, from the same sale records
// as the sales table, so the numbers always agree.

import { useState } from "react";
import { Banknote, CalendarDays, Gift, Package as PackageIcon, Percent, ShoppingCart, Ticket, Wallet } from "lucide-react";

import { agentStock, saleTimeMs } from "@/components/dashboard/agents/agentLedger";
import { defaultPeriod, inPeriod, periodLabel, type PeriodKind, type RevenuePeriod } from "@/components/dashboard/agents/directory/revenuePeriod";
import { sym } from "@/components/dashboard/shared/currency";
import type { Voucher, VoucherBatch } from "@/components/dashboard/shared/types";
import { revenueDate } from "@/components/dashboard/shared/revenueDay";
import type { AgentSale, VoucherSource } from "./salesData";

export const SOURCE_INFO: Record<VoucherSource, { label: string; short: string; icon: typeof Ticket; bar: string; chip: string }> = {
  made: { label: "Made by the agent", short: "Made", icon: Ticket, bar: "bg-[#2563eb]", chip: "bg-[#eff6ff] text-[#1d4ed8]" },
  bought: { label: "Bought (paid from wallet)", short: "Bought", icon: ShoppingCart, bar: "bg-[#16a34a]", chip: "bg-[#ecfdf3] text-[#15803d]" },
  sent: { label: "Sent by the admin", short: "From admin", icon: Gift, bar: "bg-[#7c3aed]", chip: "bg-[#f5f3ff] text-[#6d28d9]" },
};
const SOURCES: VoucherSource[] = ["made", "bought", "sent"];

const QUICK: Array<{ kind: PeriodKind; label: string }> = [
  { kind: "today", label: "Today" },
  { kind: "week", label: "This week" },
  { kind: "month", label: "This month" },
  { kind: "all", label: "All time" },
];

const money = (n: number) => `${sym()} ${n.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0);

export function SalesAccount({
  agentId,
  sales,
  vouchers,
  batches,
  rate,
  showCommission,
  period: fixedPeriod,
  you = true,
}: {
  agentId: string;
  /** Every sale (all time); the account picks out the period's. */
  sales: AgentSale[];
  vouchers: Voucher[];
  batches: VoucherBatch[];
  rate: number;
  showCommission: boolean;
  /** The page's period. Without one, the card shows its own Today / week / month / all time chips. */
  period?: RevenuePeriod;
  /** Wording: "you" (the agent's own page) or "this agent" (the admin). */
  you?: boolean;
}) {
  const [ownKind, setOwnKind] = useState<PeriodKind>("month");
  const period = fixedPeriod ?? { ...defaultPeriod(), kind: ownKind };
  const inside = sales.filter((s) => inPeriod(saleTimeMs(s.voucher), period));
  const total = inside.reduce((sum, s) => sum + s.amount, 0);
  const count = inside.length;

  const bySource = SOURCES.map((source) => {
    const list = inside.filter((s) => s.source === source);
    return { source, count: list.length, total: list.reduce((sum, s) => sum + s.amount, 0) };
  });

  // Best day in the period.
  const byDay = new Map<string, number>();
  inside.forEach((s) => {
    const day = revenueDate(saleTimeMs(s.voucher)).toLocaleDateString("en-GB", { weekday: "short", day: "2-digit", month: "short", year: "numeric" });
    byDay.set(day, (byDay.get(day) ?? 0) + s.amount);
  });
  const best = [...byDay.entries()].sort((a, b) => b[1] - a[1])[0];
  const packagesSold = new Set(inside.map((s) => s.voucher.packageName)).size;

  // Paid from the wallet for vouchers bought in the period (by when the batch was made).
  const paid = batches
    .filter((b) => b.agentId === agentId && (b.walletCharged ?? 0) > 0)
    .filter((b) => (Number.isFinite(b.createdAtMs) ? inPeriod(b.createdAtMs, period) : period.kind === "all"))
    .reduce((sum, b) => sum + (b.walletCharged ?? 0), 0);

  // Stock right now (all time, this agent's own vouchers).
  const stock = agentStock(agentId, vouchers, batches).held;
  const soldNow = stock.filter((v) => v.status === "Used").length;
  const available = stock.filter((v) => v.status === "Available").length;
  const other = stock.length - soldNow - available;

  const who = you ? "you" : "this agent";
  const Who = you ? "You" : "This agent";

  return (
    <section data-testid="sales-account" className="mb-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-bold uppercase tracking-wide text-muted">Sales account</h2>
        {!fixedPeriod && (
          <div className="flex flex-wrap gap-1.5">
            {QUICK.map((q) => (
              <button
                key={q.kind}
                type="button"
                onClick={() => setOwnKind(q.kind)}
                className={`rounded-full px-3 py-1 text-xs font-semibold ${ownKind === q.kind ? "bg-primary text-on-primary" : "bg-soft text-ink-2 hover:bg-line"}`}
              >
                {q.label}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="grid gap-3 lg:grid-cols-[1.3fr_1fr]">
        {/* Total from every voucher, and how it splits by source */}
        <article className="rounded-2xl bg-surface p-5 shadow-sm">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-muted">
            <Banknote size={13} /> Total sales · {periodLabel(period)}
          </p>
          <p data-testid="account-total" className="mt-1 text-3xl font-black text-ink">{money(total)}</p>
          <p className="text-sm text-muted">
            {count} voucher{count === 1 ? "" : "s"} sold, from every source: made, bought and sent by the admin.
          </p>

          <div className="mt-4 flex h-3 overflow-hidden rounded-full bg-soft" aria-hidden>
            {bySource.map((r) => (r.total > 0 ? <span key={r.source} className={SOURCE_INFO[r.source].bar} style={{ width: `${pct(r.total, total)}%` }} /> : null))}
          </div>

          <div className="mt-4 space-y-2">
            {bySource.map((r) => {
              const info = SOURCE_INFO[r.source];
              return (
                <div key={r.source} className="flex items-center gap-3 text-sm" data-testid={`account-source-${r.source}`}>
                  <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${info.bar}`} />
                  <span className="flex-1 text-ink-2">{info.label}</span>
                  <span className="w-20 text-right text-xs text-muted">{r.count} sold</span>
                  <span className="w-12 text-right text-xs text-muted">{pct(r.total, total)}%</span>
                  <span className="w-28 text-right font-bold text-ink">{money(r.total)}</span>
                </div>
              );
            })}
          </div>
        </article>

        {/* Key figures */}
        <div className="grid grid-cols-2 gap-3">
          <Figure icon={Banknote} label="Average sale" value={money(count ? total / count : 0)} />
          {showCommission ? (
            <Figure icon={Percent} label={`Commission (${rate}%)`} value={money((total * rate) / 100)} testId="account-commission" />
          ) : (
            <Figure icon={PackageIcon} label="Packages sold" value={String(packagesSold)} />
          )}
          <Figure icon={Wallet} label={`${Who} paid for bought vouchers`} value={money(paid)} testId="account-paid" />
          <Figure icon={CalendarDays} label="Best day" value={best ? money(best[1]) : "—"} note={best ? best[0] : undefined} />
        </div>
      </div>

      {/* Stock now */}
      <article className="rounded-2xl bg-surface p-5 shadow-sm" data-testid="account-stock">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="text-sm font-bold text-ink">Vouchers {who === "you" ? "you hold" : "this agent holds"} now</p>
          <p className="text-xs text-muted">All time, from every source</p>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-5">
          <Stat label="Got in total" value={stock.length} />
          <Stat label="Sold" value={soldNow} />
          <Stat label="Still to sell" value={available} />
          <Stat label="Expired / other" value={other} />
          <Stat label="Sold so far" value={`${pct(soldNow, stock.length)}%`} />
        </div>
      </article>
    </section>
  );
}

function Figure({ icon: Icon, label, value, note, testId }: { icon: typeof Ticket; label: string; value: string; note?: string; testId?: string }) {
  return (
    <div className="rounded-2xl bg-surface p-4 shadow-sm">
      <p className="flex items-center gap-1.5 text-xs font-semibold text-muted">
        <Icon size={13} /> {label}
      </p>
      <p className="mt-1 text-lg font-black text-ink" data-testid={testId}>{value}</p>
      {note && <p className="text-xs text-faint">{note}</p>}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="rounded-xl bg-soft-2 px-3 py-2.5 text-center">
      <p className="text-lg font-black text-ink">{value}</p>
      <p className="text-xs text-muted">{label}</p>
    </div>
  );
}
