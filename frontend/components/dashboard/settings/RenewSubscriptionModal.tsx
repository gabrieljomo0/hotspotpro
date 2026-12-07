"use client";

import { useState, type FormEvent } from "react";
import { X } from "lucide-react";

import { formatAccessDate, accessChanged, useAccess } from "@/components/dashboard/shared/useAccess";
import { billingChanged, billingMoney, useBilling } from "@/components/dashboard/shared/useBilling";
import { useMe } from "@/components/dashboard/shared/useMe";
import { PaystackRenew } from "./PaystackRenew";

const PERIOD_OPTIONS = [1, 3, 6, 12];

// Renewing the HotspotPro subscription. Owners pay for real through Paystack (MoMo prompt or card).
// Without Paystack set up on the server, only the platform owner (super admin) can record months.
export function RenewSubscriptionModal({ onClose }: { onClose: () => void }) {
  const access = useAccess();
  const billing = useBilling();
  const me = useMe();
  const [months, setMonths] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (billing?.enabled) return <PaystackRenew billing={billing} onClose={onClose} />;

  async function record(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/access", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ months }) });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) return setError(data.message ?? "Could not record the months.");
      accessChanged();
      billingChanged();
      onClose();
    } catch {
      setError("Could not reach the server.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
        <div className="mb-1 flex items-start justify-between">
          <h3 className="text-lg font-bold text-[#1a1a1a]">Renew Subscription</h3>
          <button type="button" onClick={onClose} aria-label="Close" className="text-[#a3a3a3] hover:text-[#525252]">
            <X size={18} />
          </button>
        </div>
        <p className="mb-5 text-sm text-[#737373]">
          {access?.locked
            ? "Your subscription has run out. Renewing switches your Wi-Fi back on from today."
            : `Your subscription is paid until ${access ? formatAccessDate(access.untilMs) : "…"}.`}
        </p>

        {!billing ? (
          <p className="text-sm text-[#a3a3a3]">Loading…</p>
        ) : me?.super ? (
          <form onSubmit={record} className="space-y-4" data-testid="record-months-form">
            <p className="rounded-xl bg-amber-50 px-4 py-3 text-xs text-amber-900">
              Online payment is not set up on the server. As the platform owner you can record months paid to you another way.
            </p>
            <label className="block">
              <span className="mb-1.5 block text-sm font-semibold text-[#525252]">Months to add</span>
              <select value={months} onChange={(e) => setMonths(Number(e.target.value))} className="h-11 w-full rounded-xl border border-[#e6e6e6] bg-white px-3 text-sm outline-none focus:border-emerald-500">
                {PERIOD_OPTIONS.map((m) => <option key={m} value={m}>{m} month{m === 1 ? "" : "s"} ({billingMoney(m * billing.monthlyFee, billing.currency)})</option>)}
              </select>
            </label>
            {error && <p className="text-sm font-semibold text-red-600">{error}</p>}
            <div className="flex gap-2 pt-2">
              <button type="submit" disabled={busy} className="rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-600 disabled:opacity-60">{busy ? "Saving…" : "Record months"}</button>
              <button type="button" onClick={onClose} className="rounded-xl border border-[#e6e6e6] bg-white px-5 py-2.5 text-sm font-bold text-[#525252]">Cancel</button>
            </div>
          </form>
        ) : (
          <div data-testid="renew-unavailable">
            <p className="rounded-xl bg-[#f4f4f4] px-4 py-3 text-sm text-[#525252]">
              Online payment is not available yet. Contact HotspotPro support to renew your subscription.
            </p>
            <button type="button" onClick={onClose} className="mt-4 rounded-xl border border-[#e6e6e6] bg-white px-5 py-2.5 text-sm font-bold text-[#525252]">Close</button>
          </div>
        )}
      </div>
    </div>
  );
}
