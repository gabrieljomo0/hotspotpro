"use client";

// Commission billing: what each router sold and the commission on it.

import { useState } from "react";
import { Percent } from "lucide-react";

import { money } from "../shared/currency";
import { periodLabel, type Period } from "./commission";
import { useCommissionFigures } from "./useCommissionFigures";

const PERIODS: { id: Period; label: string }[] = [
  { id: "this-month", label: "This month" },
  { id: "last-month", label: "Last month" },
  { id: "all", label: "All time" },
];

export function CommissionSection() {
  const [period, setPeriod] = useState<Period>("this-month");
  const fig = useCommissionFigures(period);

  return (
    <article data-testid="commission-section" className="mb-5 overflow-hidden rounded-2xl bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-6 py-5">
        <div className="flex items-center gap-2">
          <Percent size={16} className="text-ink" />
          <div>
            <h3 className="text-base font-bold text-ink">Commission by router</h3>
            <p className="text-xs text-muted">
              {fig.rate}% of each router&apos;s voucher sales — {periodLabel(period)}.
            </p>
          </div>
        </div>
        <div className="flex gap-1 rounded-lg bg-soft p-1">
          {PERIODS.map((p) => (
            <button
              key={p.id}
              type="button"
              data-testid={`period-${p.id}`}
              aria-pressed={period === p.id}
              onClick={() => setPeriod(p.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-bold ${period === p.id ? "bg-surface text-ink" : "text-muted"}`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[520px] text-left text-sm">
          <thead className="bg-soft text-xs text-muted">
            <tr>
              <th className="px-5 py-3 font-semibold">Router</th>
              <th className="px-5 py-3 text-right font-semibold">Vouchers sold</th>
              <th className="px-5 py-3 text-right font-semibold">Sales</th>
              <th className="px-5 py-3 text-right font-semibold">Commission ({fig.rate}%)</th>
            </tr>
          </thead>
          <tbody data-testid="commission-rows" className="divide-y divide-line">
            {fig.rows.map((row) => (
              <tr key={row.ip} data-testid={`commission-row-${row.ip}`}>
                <td className="px-5 py-3 font-semibold text-ink">{row.name}</td>
                <td className="px-5 py-3 text-right text-ink-2">{Math.round(row.sold * 100) / 100}</td>
                <td className="px-5 py-3 text-right text-ink-2">{money(row.sales)}</td>
                <td className="px-5 py-3 text-right font-bold text-ink">{money(row.commission)}</td>
              </tr>
            ))}
            {fig.rows.length === 0 && (
              <tr>
                <td colSpan={4} data-testid="commission-empty" className="px-5 py-8 text-center text-sm text-faint">
                  No voucher sales in this period, so there is no commission.
                </td>
              </tr>
            )}
          </tbody>
          {fig.rows.length > 0 && (
            <tfoot className="border-t-2 border-line bg-soft">
              <tr>
                <td className="px-5 py-3 font-bold text-ink">Total</td>
                <td className="px-5 py-3 text-right font-bold text-ink">{Math.round(fig.shown.sold * 100) / 100}</td>
                <td data-testid="commission-total-sales" className="px-5 py-3 text-right font-bold text-ink">{money(fig.shown.sales)}</td>
                <td data-testid="commission-total" className="px-5 py-3 text-right font-bold text-ink">{money(fig.shown.commission)}</td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </article>
  );
}
