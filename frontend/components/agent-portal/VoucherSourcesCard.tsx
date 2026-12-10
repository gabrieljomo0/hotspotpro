"use client";

// Agent overview → "Sales by voucher source": the agent's sales account split by where their vouchers
// came from: ones they made themselves, ones they bought (paid from their wallet when making them),
// and ones their admin sent them. Also says how this agent gets vouchers (set by their admin).

import { Gift, ShoppingCart, Ticket } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { sym } from "@/components/dashboard/shared/currency";
import type { AgentProfile } from "@/components/dashboard/shared/types";
import { VOUCHER_MODES, voucherModeOf } from "@/components/dashboard/agents/agentSettings";
import { voucherSourceAccounts, type VoucherSource } from "./salesData";

const LABELS: Record<VoucherSource, { title: string; hint: string; icon: typeof Ticket; tone: string }> = {
  made: { title: "Made by you", hint: "Vouchers you created yourself", icon: Ticket, tone: "bg-tint text-link" },
  bought: { title: "Bought by you", hint: "Paid from your wallet when you made them", icon: ShoppingCart, tone: "bg-[#ecfdf3] text-[#15803d]" },
  sent: { title: "Sent by your admin", hint: "Vouchers your admin pushed to you", icon: Gift, tone: "bg-[#f5f3ff] text-[#6d28d9]" },
};

const money = (n: number) => `${sym()} ${n.toLocaleString(undefined, { maximumFractionDigits: 2 })}`;

export function VoucherSourcesCard({ agent }: { agent: AgentProfile }) {
  const { vouchers, voucherBatches, packages } = useDashboard();
  const rows = voucherSourceAccounts(agent.id, vouchers, voucherBatches, packages);
  const total = rows.reduce(
    (t, r) => ({ vouchers: t.vouchers + r.vouchers, sold: t.sold + r.sold, left: t.left + r.left, salesValue: t.salesValue + r.salesValue }),
    { vouchers: 0, sold: 0, left: 0, salesValue: 0 },
  );
  const mode = VOUCHER_MODES.find((m) => m.value === voucherModeOf(agent));

  return (
    <article className="mt-5 rounded-2xl bg-surface p-5 shadow-sm" data-testid="voucher-sources">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm font-bold text-ink">Sales by voucher source</p>
          <p className="text-xs text-faint">Your vouchers and sales, split by where the vouchers came from.</p>
        </div>
        {mode && (
          <span className="rounded-full bg-soft px-3 py-1 text-xs font-semibold text-ink-2" data-testid="voucher-mode">
            {mode.agentLabel}
          </span>
        )}
      </div>

      <div className="mt-4 grid gap-3 md:grid-cols-3">
        {rows.map((r) => {
          const l = LABELS[r.source];
          return (
            <div key={r.source} className="rounded-xl border border-line-soft p-4" data-testid={`voucher-source-${r.source}`}>
              <div className="flex items-center gap-2">
                <span className={`flex h-8 w-8 items-center justify-center rounded-lg ${l.tone}`}>
                  <l.icon size={15} />
                </span>
                <div>
                  <p className="text-sm font-bold text-ink">{l.title}</p>
                  <p className="text-[11px] text-faint">{l.hint}</p>
                </div>
              </div>
              <p className="mt-3 text-xl font-black text-ink" data-testid="source-sales">{money(r.salesValue)}</p>
              <p className="text-xs text-muted">sales</p>
              <dl className="mt-3 grid grid-cols-3 gap-2 text-center text-xs">
                <div className="rounded-lg bg-soft-2 py-1.5">
                  <dt className="text-faint">Vouchers</dt>
                  <dd className="font-bold text-ink">{r.vouchers}</dd>
                </div>
                <div className="rounded-lg bg-soft-2 py-1.5">
                  <dt className="text-faint">Sold</dt>
                  <dd className="font-bold text-ink">{r.sold}</dd>
                </div>
                <div className="rounded-lg bg-soft-2 py-1.5">
                  <dt className="text-faint">Left</dt>
                  <dd className="font-bold text-ink">{r.left}</dd>
                </div>
              </dl>
              {r.source === "bought" && r.paid > 0 && <p className="mt-2 text-xs text-muted">You paid {money(r.paid)} for these.</p>}
            </div>
          );
        })}
      </div>

      <p className="mt-3 text-xs text-muted" data-testid="voucher-sources-total">
        All together: {total.vouchers} vouchers, {total.sold} sold, {total.left} left, {money(Math.round(total.salesValue * 100) / 100)} in sales.
      </p>
    </article>
  );
}
