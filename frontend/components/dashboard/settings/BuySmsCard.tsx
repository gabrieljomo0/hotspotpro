"use client";

// Settings → Messages & alerts: SMS bought from HotspotPro, for a business with no SMS company of its own.

import { useEffect, useRef, useState } from "react";

import { useDashboard } from "../context/DashboardContext";
import { InfoTip } from "../shared/InfoTip";
import { billingChanged, billingMoney, type BillingInfo } from "../shared/useBilling";
import { PaystackRenew } from "./PaystackRenew";

export function BuySmsCard({ billing, sms, ownOn }: { billing: BillingInfo; sms: NonNullable<BillingInfo["sms"]>; ownOn: boolean }) {
  const { showToast } = useDashboard();
  const [buying, setBuying] = useState<string | null>(null);
  const checked = useRef(false);
  const bundle = sms.bundles.find((b) => b.id === buying);

  // Back from Paystack's card page: confirm the payment once.
  useEffect(() => {
    if (checked.current) return;
    checked.current = true;
    const params = new URLSearchParams(window.location.search);
    const reference = params.get("reference") || params.get("trxref");
    if (!reference) return;
    window.history.replaceState(null, "", window.location.pathname);
    fetch(`/api/billing/verify?reference=${encodeURIComponent(reference)}`, { cache: "no-store" })
      .then(async (r) => ({ ok: r.ok, body: (await r.json().catch(() => ({}))) as { message?: string } }))
      .then(({ ok, body }) => {
        showToast(body.message ?? (ok ? "Payment received." : "Could not confirm the payment."));
        billingChanged();
      })
      .catch(() => showToast("Could not confirm the payment. If money left your account the SMS will be added shortly."));
  }, [showToast]);

  return (
    <article className="rounded-2xl border border-line bg-surface p-6 shadow-sm" data-testid="buy-sms">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 text-lg font-bold text-ink">
          SMS from HotspotPro
          <InfoTip label="About SMS from HotspotPro">
            No account with an SMS company? Buy SMS here and your texts go out through HotspotPro. They are used only while your own SMS gateway below is off. A long text counts as more than
            one SMS: 160 letters each, or 70 with emojis and special letters. A text that is refused costs nothing.
          </InfoTip>
        </h3>
        <p className="text-sm text-muted" data-testid="sms-left"><span className="text-2xl font-black text-ink">{sms.left.toLocaleString()}</span> SMS left{ownOn && sms.left > 0 ? ", kept while your own gateway is on" : ""}</p>
      </div>
      {sms.bundles.length > 0 && (
        <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {sms.bundles.map((b) => (
            <div key={b.id} className="flex items-center justify-between gap-3 rounded-xl border border-line px-4 py-3">
              <div>
                <p className="font-bold text-ink">{b.sms.toLocaleString()} SMS</p>
                <p className="text-sm text-muted">{billingMoney(b.price, billing.currency)}</p>
              </div>
              <button type="button" disabled={!billing.enabled} title={billing.enabled ? undefined : "Online payment is not set up yet."} onClick={() => setBuying(b.id)} className="rounded-xl bg-primary px-4 py-2 text-sm font-bold text-on-primary disabled:opacity-40" data-testid="buy-sms-bundle">Buy</button>
            </div>
          ))}
        </div>
      )}
      {bundle && (
        <PaystackRenew
          billing={billing}
          onClose={() => setBuying(null)}
          addon={{ product: "sms", bundle: bundle.id, title: `${bundle.sms.toLocaleString()} SMS`, once: true, monthlyFee: bundle.price, intro: "Added to your SMS as soon as you pay. They do not run out with time.", onPaid: billingChanged }}
        />
      )}
    </article>
  );
}
