"use client";

// Whether a voucher that was added, or a renewal, counts in the revenue; the owner can change it here.

import { useState } from "react";
import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { money } from "@/components/dashboard/shared/currency";

export type Counted = { code: string; counted: boolean; price: number | null; online?: boolean; byHand?: boolean };

export function CountedCell({ sale, onChanged }: { sale: Counted; onChanged: () => void }) {
  const { voucherAction, currentAgent } = useDashboard();
  const [busy, setBusy] = useState(false);
  // Paid online stays counted: that money came in.
  const can = currentAgent.isDefault && (sale.counted ? !sale.online : sale.byHand);
  async function change() {
    setBusy(true);
    if (await voucherAction([sale.code], sale.counted ? "free" : "paid")) onChanged();
    setBusy(false);
  }
  return (
    <span className="block" data-testid="counted">
      <span className="font-semibold text-ink">{sale.counted ? `Counted${sale.price ? `, ${money(sale.price)}` : ""}` : "Not counted"}</span>
      {can && <button type="button" disabled={busy} onClick={() => void change()} data-testid="counted-change" className="block text-xs font-semibold text-ink-2 underline underline-offset-2 hover:text-ink disabled:opacity-50">{sale.counted ? "Do not count it" : "Count it"}</button>}
    </span>
  );
}
