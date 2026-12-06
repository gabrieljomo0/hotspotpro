"use client";

// Billing & Subscription: automatic renewal with the card or mobile money wallet the owner paid with on
// Paystack. Also finishes a payment when the owner comes back from Paystack's checkout.

import { useEffect, useRef, useState } from "react";
import { CreditCard, RefreshCw, Trash2 } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { accessChanged } from "@/components/dashboard/shared/useAccess";
import { billingChanged, billingMoney, useBilling } from "@/components/dashboard/shared/useBilling";

export function AutoRenewCard({ onRenew }: { onRenew: () => void }) {
  const billing = useBilling();
  const { showToast } = useDashboard();
  const [busy, setBusy] = useState(false);
  const checked = useRef(false);

  // Back from Paystack: ?reference=… (Paystack also sends trxref). Check it once and add the months.
  useEffect(() => {
    if (checked.current) return;
    checked.current = true;
    const params = new URLSearchParams(window.location.search);
    const reference = params.get("reference") || params.get("trxref");
    if (!reference) return;
    window.history.replaceState(null, "", window.location.pathname);
    fetch(`/api/billing/verify?reference=${encodeURIComponent(reference)}`, { cache: "no-store" })
      .then(async (r) => ({ ok: r.ok, body: (await r.json().catch(() => ({}))) as { message?: string; months?: number } }))
      .then(({ ok, body }) => {
        showToast(ok ? `Payment received. ${body.message ?? "Your subscription was renewed."}` : body.message ?? "Could not confirm the payment.");
        accessChanged();
        billingChanged();
      })
      .catch(() => showToast("Could not confirm the payment. If money left your account it will be added shortly."));
  }, [showToast]);

  if (!billing?.enabled) return null;

  async function call(url: string, method: string, body?: unknown) {
    setBusy(true);
    const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined }).catch(() => null);
    setBusy(false);
    if (!r?.ok) return showToast("Could not save. Try again.");
    billingChanged();
  }

  const method = billing.method;
  return (
    <article data-testid="auto-renew-card" className="mb-5 rounded-2xl border border-[#e6e6e6] bg-white p-6 shadow-[0_8px_24px_rgba(26,26,26,0.06)]">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <RefreshCw size={16} className="text-[#1a1a1a]" />
          <div>
            <h3 className="text-base font-bold text-[#1a1a1a]">Automatic Renewal</h3>
            <p className="text-xs text-[#737373]">
              Renew every {billing.months} month{billing.months === 1 ? "" : "s"} ({billingMoney(billing.months * billing.monthlyFee, billing.currency)}) from your saved card or wallet, 2 days before your subscription ends.
            </p>
          </div>
        </div>
        {method?.reusable && (
          <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-semibold text-[#1a1a1a]">
            <input
              type="checkbox"
              data-testid="auto-renew-toggle"
              checked={billing.wantsAutoRenew}
              disabled={busy}
              onChange={(e) => void call("/api/billing/auto-renew", "PUT", { enabled: e.target.checked })}
              className="h-4 w-4"
            />
            {billing.wantsAutoRenew ? "On" : "Off"}
          </label>
        )}
      </div>

      {method ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#f4f4f4] p-4">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#f4f4f4] text-[#1a1a1a]">
              <CreditCard size={18} />
            </span>
            <div>
              <p className="text-sm font-bold text-[#1a1a1a]">{method.label}</p>
              <p className="text-xs text-[#737373]">
                {method.reusable
                  ? billing.autoRenew
                    ? "Will be charged automatically when there is money on it."
                    : "Saved. Switch automatic renewal on to use it."
                  : "Paystack cannot charge this method again by itself. Pay with a card to renew automatically."}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => void call("/api/billing/method", "DELETE")}
            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold text-[#b91c1c] hover:bg-red-50"
          >
            <Trash2 size={13} />
            Remove
          </button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-[#e6e6e6] p-4">
          <p className="text-sm text-[#737373]">No card or wallet saved yet. Pay once with “Renew automatically” ticked to save it.</p>
          <button type="button" onClick={onRenew} className="rounded-xl bg-emerald-500 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-600">
            Pay now
          </button>
        </div>
      )}

      {billing.lastResult && billing.lastAttemptAt && (
        <p className="mt-3 text-xs text-[#737373]">
          Last automatic try {new Date(billing.lastAttemptAt).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}: {billing.lastResult}
        </p>
      )}

      {billing.payments.length > 0 && (
        <div className="mt-4">
          <p className="mb-2 text-xs font-bold uppercase tracking-wide text-[#a3a3a3]">Paystack payments</p>
          <ul className="divide-y divide-[#f4f4f4] text-sm">
            {billing.payments.slice(0, 6).map((p) => (
              <li key={p.reference} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="text-[#525252]">
                  {new Date(p.at).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })} · {p.months} month{p.months === 1 ? "" : "s"}
                  {p.auto && <span className="ml-1.5 rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-bold text-emerald-700">Automatic</span>}
                </span>
                <span className="font-bold text-[#1a1a1a]">{billingMoney(p.amount, p.currency)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </article>
  );
}
