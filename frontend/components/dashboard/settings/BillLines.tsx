"use client";

// A HotspotPro bill, line by line, with its total. Monthly lines are multiplied by the months being paid.

import { billAmount, billCreditUsed, billingMoney, type Bill } from "@/components/dashboard/shared/useBilling";

export function BillLines({ bill, months = 1, currency, totalLabel = "Total" }: { bill: Bill; months?: number; currency: string; totalLabel?: string }) {
  return (
    <div data-testid="bill-lines" className="text-sm">
      <ul className="divide-y divide-line-soft">
        {bill.lines.map((l) => (
          <li key={l.key} className="flex items-start justify-between gap-4 py-2">
            <span>
              <span className="block font-semibold text-ink">{l.label}</span>
              <span className="text-xs text-muted">{l.detail}{l.monthly && months > 1 ? ` × ${months} months` : ""}</span>
            </span>
            <span className="whitespace-nowrap font-semibold tabular-nums text-ink">{billingMoney(l.monthly ? l.amount * months : l.amount, currency)}</span>
          </li>
        ))}
        {billCreditUsed(bill, months) > 0 && (
          <li className="flex items-start justify-between gap-4 py-2">
            <span><span className="block font-semibold text-ink">Paid before</span><span className="text-xs text-muted">Taken off this bill</span></span>
            <span className="whitespace-nowrap font-semibold tabular-nums text-ink">− {billingMoney(billCreditUsed(bill, months), currency)}</span>
          </li>
        )}
      </ul>
      <p className="flex items-center justify-between gap-4 border-t border-line pt-2.5 text-base font-black text-ink">
        <span>{totalLabel}</span>
        <span data-testid="bill-total" className="tabular-nums">{billingMoney(billAmount(bill, months), currency)}</span>
      </p>
    </div>
  );
}
