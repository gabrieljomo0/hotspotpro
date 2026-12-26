"use client";

// Billing & Subscription: automatic renewal with the card or mobile money wallet the owner paid with on
// Paystack. Also finishes a payment when the owner comes back from Paystack's checkout.

import { confirmThen } from "@/components/dashboard/shared/askConfirm";
import { useEffect, useRef, useState } from "react";
import { CreditCard, RefreshCw, Trash2 } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { accessChanged } from "@/components/dashboard/shared/useAccess";
import { billingChanged, billingMoney, useBilling } from "@/components/dashboard/shared/useBilling";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";

export function AutoRenewCard({ onRenew, hidden }: { onRenew: () => void; hidden?: boolean }) {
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

  if (!billing?.enabled || hidden) return null;

  async function call(url: string, method: string, body?: unknown) {
    setBusy(true);
    const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined }).catch(() => null);
    setBusy(false);
    if (!r?.ok) return showToast("Could not save. Try again.");
    billingChanged();
  }

  const method = billing.method;
  return (
    <article data-testid="auto-renew-card" className="mb-4 rounded-2xl border border-line bg-surface p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h3 className="flex items-center gap-1.5 text-base font-bold text-ink">
          <RefreshCw size={16} />
          Automatic payment
          <InfoTip label="About automatic renewal">
            {billing.plan === "flat"
              ? `Pays every ${billing.months} month${billing.months === 1 ? "" : "s"} (${billingMoney(billing.months * (billing.flat?.bill.monthly ?? 0), billing.currency)}) from your saved card or wallet, 2 days before your paid time ends.`
              : "When each 30 days end, your bill is paid from your saved card or wallet."}
          </InfoTip>
        </h3>
        {method?.reusable && (
          <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-semibold text-ink">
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
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line-soft p-4">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-soft text-ink">
              <CreditCard size={18} />
            </span>
            <div>
              <p className="text-sm font-bold text-ink">{method.label}</p>
              <p className="text-xs text-muted">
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
            onClick={() => confirmThen("Remove this way of paying? Your subscription no longer renews by itself with it.", "Remove", () => void call("/api/billing/method", "DELETE"))}
            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold text-[#b91c1c] hover:bg-red-50"
          >
            <Trash2 size={13} />
            Remove
          </button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-line p-4">
          <p className="text-sm text-muted">No card or wallet saved yet. Pay once with “Pay automatically” ticked to save it.</p>
          <button type="button" onClick={onRenew} className="rounded-xl bg-emerald-500 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-600">
            Pay now
          </button>
        </div>
      )}

      {billing.lastResult && billing.lastAttemptAt && (
        <p className="mt-3 text-xs text-muted">
          Last automatic try {new Date(billing.lastAttemptAt).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}: {billing.lastResult}
        </p>
      )}

    </article>
  );
}
