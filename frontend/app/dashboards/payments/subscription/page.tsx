"use client";

// Payment → Subscription: how long your subscription runs, renewing, automatic renewal, and below it
// every payment you have made to HotspotPro. Explanations sit behind (i) buttons.

import { useState } from "react";
import dynamic from "next/dynamic";
import { CalendarClock, Search } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { Figure, PaymentTabs } from "@/components/dashboard/payments/PaymentTabs";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { money, sym } from "@/components/dashboard/shared/currency";
import { billingMoney, paymentChannel, paymentTotals, useBilling } from "@/components/dashboard/shared/useBilling";
import { accessStatusLabel, formatAccessDate, useAccess } from "@/components/dashboard/shared/useAccess";
import { AutoRenewCard } from "@/components/dashboard/settings/AutoRenewCard";

// Only needed once "Renew" is clicked.
const RenewSubscriptionModal = dynamic(
  () => import("@/components/dashboard/settings/RenewSubscriptionModal").then((m) => m.RenewSubscriptionModal),
  { ssr: false },
);

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export default function SubscriptionPage() {
  const { subscription } = useDashboard();
  const [renewOpen, setRenewOpen] = useState(false);
  const [query, setQuery] = useState("");
  const billing = useBilling();
  const fee = billing?.monthlyFee ?? subscription.monthlyFee;
  const feeText = billing ? billingMoney(fee, billing.currency) : `${sym()} ${fee.toFixed(2)}`;
  const totals = paymentTotals(billing);
  const paidText = billing ? billingMoney(totals.total, billing.currency) : "…";

  // The real subscription period, kept by the server. When it runs out the captive portal is deactivated.
  const access = useAccess();
  const status = accessStatusLabel(access);
  const paidUntil = access ? formatAccessDate(access.untilMs) : "…";
  const daysLeft = access?.daysLeft ?? 0;
  const graceLeft = access?.graceDaysLeft ?? 0;
  const memberSince = access?.memberSince ? formatAccessDate(Date.parse(access.memberSince)) : subscription.memberSince;
  const free = access?.mode === "free";
  const warn = !!access && !free && (access.locked || access.mode === "grace" || daysLeft <= 7);
  const tone = access?.locked ? "bad" : warn ? "warn" : "good";

  const headline = !access
    ? "…"
    : free
      ? "Free for now: nothing to pay"
      : access.locked
        ? "Subscription ended: your Wi-Fi is off"
        : access.mode === "grace"
          ? `Ended ${paidUntil}: renew within ${plural(graceLeft, "day")}`
          : access.mode === "trial"
            ? `Free trial: ${plural(daysLeft, "day")} left`
            : `Active until ${paidUntil}`;

  const payments = billing?.payments ?? [];
  const visible = payments.filter((p) => {
    if (!query) return true;
    const q = query.toLowerCase();
    return p.reference.toLowerCase().includes(q) || paymentChannel(p.channel).toLowerCase().includes(q);
  });

  return (
    <PaymentTabs active="subscription">
      {/* Status and renew */}
      <article
        data-testid="access-banner"
        className="mb-4 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-line bg-surface p-5"
      >
        <div className="flex items-center gap-3">
          <span className={`h-3 w-3 shrink-0 rounded-full ${tone === "bad" ? "bg-red-500" : tone === "warn" ? "bg-amber-500" : "bg-emerald-500"}`} />
          <div>
            <p className="flex items-center gap-1.5 text-base font-bold text-ink">
              {headline}
              <InfoTip label="What happens when it runs out">
                {free
                  ? "Your Wi-Fi stays on. You will be told well before any charges start, and you get a free period first."
                  : "When the days run out you get 7 more days to renew. After that your captive portal is switched off: customers see “Network unavailable, contact the network administrator” until you renew. Routers switch back on at their next check-in after you pay."}
              </InfoTip>
            </p>
            <p className="text-xs text-muted">{status}</p>
          </div>
        </div>
        {!free && (
          <button
            type="button"
            data-testid="renew-button"
            onClick={() => setRenewOpen(true)}
            className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-on-primary hover:bg-primary-hover"
          >
            <CalendarClock size={16} />
            Renew / Pay ahead
          </button>
        )}
      </article>

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Figure
          label="Days left"
          value={<span data-testid="days-remaining">{free ? "No limit" : access?.locked ? "0" : daysLeft}</span>}
          tone={free ? undefined : tone}
          tip={free ? "Nothing to renew." : `Paid until ${paidUntil}. Billing day: ${access ? new Date(access.untilMs).getDate() : "…"} of each month.`}
        />
        <Figure label="Monthly fee" value={feeText} tip="One flat fee a month. No commission is taken from your sales." />
        <Figure
          label="Balance due"
          value={access?.locked ? feeText : money(0)}
          tone={access?.locked ? "bad" : undefined}
          tip={access?.locked ? "Renew at least one month to switch your Wi-Fi back on." : "All paid up."}
        />
        <Figure label="Member since" value={memberSince} />
      </div>

      {!free && <AutoRenewCard onRenew={() => setRenewOpen(true)} />}

      {/* Payment history */}
      <article className="overflow-hidden rounded-2xl border border-line bg-surface" data-testid="payment-history">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
          <div>
            <h3 className="flex items-center gap-1.5 text-base font-bold text-ink">
              Payment history
              <InfoTip label="About payment history">Every payment you have made to HotspotPro to renew your subscription.</InfoTip>
            </h3>
            <p className="text-xs text-muted">
              {plural(totals.count, "payment")} · {paidText} paid in total
            </p>
          </div>
          {payments.length > 0 && (
            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search"
                className="h-9 w-48 rounded-lg border border-line bg-surface pl-8 pr-3 text-sm outline-none focus:border-focus"
              />
            </div>
          )}
        </div>
        <div className="overflow-x-auto border-t border-line-soft">
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-muted">
              <tr>
                <th className="px-5 py-2.5 font-semibold">Date</th>
                <th className="px-5 py-2.5 font-semibold">Amount</th>
                <th className="px-5 py-2.5 font-semibold">Paid with</th>
                <th className="px-5 py-2.5 font-semibold">Reference</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line-soft">
              {visible.map((p) => (
                <tr key={p.reference}>
                  <td className="px-5 py-3 text-ink">
                    {new Date(p.at).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}
                    <span className="ml-2 text-xs text-muted">{plural(p.months, "month")}</span>
                  </td>
                  <td className="px-5 py-3 font-bold text-ink">{billingMoney(p.amount, p.currency)}</td>
                  <td className="px-5 py-3 text-ink-2">
                    {paymentChannel(p.channel)}
                    {p.auto && <span className="ml-1.5 rounded-full bg-soft px-2 py-0.5 text-xs font-semibold text-muted">auto</span>}
                  </td>
                  <td className="px-5 py-3 font-mono text-xs text-muted">{p.reference}</td>
                </tr>
              ))}
              {visible.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-5 py-8 text-center text-sm text-faint">
                    {payments.length ? "No payments match your search." : "No payments yet."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </article>

      {renewOpen && <RenewSubscriptionModal onClose={() => setRenewOpen(false)} />}
    </PaymentTabs>
  );
}
