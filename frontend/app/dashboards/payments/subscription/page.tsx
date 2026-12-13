"use client";

// Payment → Subscription: everything about your HotspotPro subscription, all live from the server: the
// plan the platform has you on, free / trial / paid, days left, billing cycle, your sales, automatic
// renewal and every payment made. Explanations sit behind (i) buttons.

import { useState } from "react";
import type React from "react";
import dynamic from "next/dynamic";
import { BarChart3, Calendar, CalendarClock, Search, Sparkles } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { Figure, PaymentTabs } from "@/components/dashboard/payments/PaymentTabs";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { money, sym } from "@/components/dashboard/shared/currency";
import { billingMoney, paymentChannel, paymentTotals, useBilling } from "@/components/dashboard/shared/useBilling";
import { accessStatusLabel, formatAccessDate, useAccess } from "@/components/dashboard/shared/useAccess";
import { AutoRenewCard } from "@/components/dashboard/settings/AutoRenewCard";
import { useCommissionFigures } from "@/components/dashboard/settings/useCommissionFigures";

// Only needed once "Renew" is clicked.
const RenewSubscriptionModal = dynamic(
  () => import("@/components/dashboard/settings/RenewSubscriptionModal").then((m) => m.RenewSubscriptionModal),
  { ssr: false },
);

function Section({ icon: Icon, title, tip, children }: { icon: typeof Calendar; title: string; tip?: string; children: React.ReactNode }) {
  return (
    <article className="mb-4 rounded-2xl border border-line bg-surface p-5">
      <h3 className="mb-4 flex items-center gap-1.5 text-base font-bold text-ink">
        <Icon size={16} />
        {title}
        {tip && <InfoTip label={`About ${title}`}>{tip}</InfoTip>}
      </h3>
      {children}
    </article>
  );
}

function Row({ label, value, tip }: { label: string; value: React.ReactNode; tip?: string }) {
  return (
    <div>
      <p className="flex items-center gap-1 text-xs font-semibold text-muted">
        {label}
        {tip && <InfoTip label={`About ${label}`}>{tip}</InfoTip>}
      </p>
      <p className="mt-0.5 text-sm font-bold text-ink">{value}</p>
    </div>
  );
}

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
  // Your sales, worked out from the real vouchers.
  const month = useCommissionFigures("this-month");
  const allTime = useCommissionFigures("all");
  // The plan the platform has this business on, and how it is being billed right now.
  // Free while HotspotPro is not charging; otherwise the plan the platform set (Standard or Pro).
  const planName = !access ? "…" : free ? "Free" : access.plan ?? "Standard";
  const billingModel = !access ? "…" : free ? "Free for now" : access.mode === "trial" ? "Free trial" : "Monthly subscription";
  const billingDay = access && !free ? `Day ${new Date(access.untilMs).getDate()} of each month` : "None while free";
  const nextBilling = !access ? "…" : free ? "None while free" : paidUntil;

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
          <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: tone === "bad" ? "#dc2626" : tone === "warn" ? "#d97706" : "#16a34a" }} />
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

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Figure label="Plan" value={planName} tone={free ? "good" : undefined} tip={free ? "Everything included, nothing to pay, while HotspotPro is free." : "The HotspotPro plan set for your business. Pro adds premium options."} />
        <Figure
          label="Status"
          value={status}
          tone={free ? "good" : tone}
          tip={free ? "HotspotPro is not charging right now. Your Wi-Fi stays on." : access?.locked ? "Wi-Fi switched off. Renew to turn it back on." : access?.mode === "grace" ? `${plural(graceLeft, "day")} left to renew.` : undefined}
        />
        <Figure
          label="Days left"
          value={<span data-testid="days-remaining">{free ? "No limit" : access?.locked ? "0" : daysLeft}</span>}
          tone={free ? undefined : tone}
          tip={free ? "Nothing to renew while it is free." : `Paid until ${paidUntil}.`}
        />
        <Figure label="Monthly fee" value={free ? money(0) : feeText} tip={free ? `Nothing to pay right now. When charging starts the fee will be ${feeText} a month.` : "One flat fee a month. No commission is taken from your sales."} />
        <Figure
          label="Balance due"
          value={access?.locked ? feeText : money(0)}
          tone={access?.locked ? "bad" : undefined}
          tip={access?.locked ? "Renew at least one month to switch your Wi-Fi back on." : "All paid up."}
        />
        <Figure label="Total paid" value={paidText} tip="Everything you have paid HotspotPro. The list is under Payment history below." />
      </div>

      <Section icon={Sparkles} title="Subscription details">
        <div className="grid gap-4 sm:grid-cols-3">
          <Row label="Plan" value={planName} />
          <Row label="Billing" value={billingModel} tip="A flat monthly fee. HotspotPro takes no commission on your sales." />
          <Row label="Member since" value={memberSince} />
          <Row label="Status" value={status} />
          <Row label="Paid until" value={free ? "Free for now" : paidUntil} />
          <Row label="Days remaining" value={free ? "No limit" : access?.locked ? "0" : daysLeft} />
        </div>
      </Section>

      <Section icon={Calendar} title="Billing cycle">
        <div className="grid gap-4 sm:grid-cols-3">
          <Row label="Billing day" value={billingDay} />
          <Row label="Next billing date" value={nextBilling} tip="Renew before this date to keep your Wi-Fi on." />
          <Row label="Grace period" value="7 days" tip="Extra time to renew after the end date, before the Wi-Fi is switched off." />
        </div>
      </Section>

      <Section icon={BarChart3} title="Account summary" tip="Your voucher sales, worked out from the vouchers sold, next to what you have paid HotspotPro.">
        <div className="grid gap-4 sm:grid-cols-3">
          <Row label="Sales this month" value={money(month.monthSales)} />
          <Row label="Total sales" value={money(allTime.shown.sales)} />
          <Row label="Paid to HotspotPro" value={paidText} />
        </div>
      </Section>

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
