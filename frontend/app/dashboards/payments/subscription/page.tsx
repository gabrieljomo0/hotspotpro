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
import { money } from "@/components/dashboard/shared/currency";
import { billAmount, billingMoney, flatBillFor, paymentChannel, paymentTotals, useBilling } from "@/components/dashboard/shared/useBilling";
import { accessStatusLabel, formatAccessDate, useAccess } from "@/components/dashboard/shared/useAccess";
import { AutoRenewCard } from "@/components/dashboard/settings/AutoRenewCard";
import { BillLines } from "@/components/dashboard/settings/BillLines";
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
  // The bill: a share of the sales so far, or the flat fee for the routers.
  const flat = billing?.plan === "flat";
  const bill = (flat ? billing?.flat?.bill : billing?.share?.bill) ?? null;
  const rate = !billing ? "…" : flat ? `${billingMoney(billing.flat?.perRouter ?? 0, billing.currency)} a router` : `${billing.share?.rate ?? 0}% of sales`;
  const overdue = !!access && (access.locked || access.mode === "grace");
  // Each router has its own date: only the ones that are due (or off) count here.
  const dueRouters = access?.routers?.filter((r) => r.locked || r.mode === "grace").length ?? 0;
  const owed = !bill ? 0 : flat ? (dueRouters && billing?.flat ? billAmount(flatBillFor(billing.flat, dueRouters), 1) : 0) : bill.once;
  const owedText = billing ? billingMoney(free ? 0 : owed, billing.currency) : "…";
  const nothingYet = !flat && !!billing && owed < billing.minBill;
  // The plan the platform has this business on, and how it is being billed right now.
  const planName = !access || !billing ? "…" : free ? "Free" : flat ? "Flat fee" : "Share of sales";
  const routers = access?.routers ?? [];
  const off = routers.filter((r) => r.locked).length;
  const [payFor, setPayFor] = useState<string[] | undefined>(undefined);
  const openRenew = (ids?: string[]) => { setPayFor(ids); setRenewOpen(true); };
  const headline = !access
    ? "…"
    : free
      ? access.given ? "Free access: there is no subscription to pay" : "Free for now: nothing to pay"
      : access.noRouters
        ? "No router to pay for yet"
        : off > 0 && !access.locked
          ? `${plural(off, "router")} switched off: not paid`
      : access.locked
        ? "Payment overdue: your Wi-Fi is off"
        : access.mode === "grace"
          ? `Payment was due ${paidUntil}: pay within ${plural(graceLeft, "day")}`
          : access.mode === "trial"
            ? `Free trial: ${plural(daysLeft, "day")} left`
            : flat ? `Paid until ${paidUntil}` : `Next bill on ${paidUntil}`;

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
                {access?.given
                  ? "HotspotPro gave you free access. Everything works without a subscription."
                  : routers.length > 0
                  ? "Each router is paid for on its own. When one is due you get 7 more days. After that only that router is switched off: customers cannot log in on it, and you cannot make vouchers for it or change it until you pay. Your other routers keep working."
                  : free
                  ? "Your Wi-Fi stays on. You will be told well before any charges start, and you get a free period first."
                  : "When a payment is due you get 7 more days to pay. After that your captive portal is switched off: customers see “Network unavailable, contact the network administrator” until you pay. Routers switch back on at their next check-in after you pay."}
              </InfoTip>
            </p>
            {routers.length === 0 && <p className="text-xs text-muted">{status}</p>}
          </div>
        </div>
        {!free && (
          <button
            type="button"
            data-testid="renew-button"
            disabled={nothingYet || access?.noRouters}
            title={nothingYet ? "Nothing to pay yet" : undefined}
            onClick={() => openRenew()}
            className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-on-primary hover:bg-primary-hover disabled:opacity-50"
          >
            <CalendarClock size={16} />
            {flat ? "Renew / Pay ahead" : "Pay now"}
          </button>
        )}
      </article>

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Figure label="Plan" value={planName} tone={free ? "good" : undefined} tip={free ? "Everything included, nothing to pay, while HotspotPro is free." : "Compare and change it under Plans."} />
        {routers.length > 0 ? <Figure label="Routers paid" value={`${routers.length - dueRouters} of ${routers.length}`} tone={tone} /> : <Figure
          label="Status"
          value={status}
          tone={free ? "good" : tone}
          tip={free ? "HotspotPro is not charging right now. Your Wi-Fi stays on." : access?.locked ? "Wi-Fi switched off. Pay to turn it back on." : access?.mode === "grace" ? `${plural(graceLeft, "day")} left to pay.` : undefined}
        />}
        <Figure
          label={routers.length > 0 ? "Days to the next payment" : flat || free ? "Days left" : "Days to your next bill"}
          value={<span data-testid="days-remaining">{free ? "No limit" : access?.locked ? "0" : daysLeft}</span>}
          tone={free ? undefined : tone}
          tip={free ? "Nothing to pay while it is free." : flat ? `Due ${paidUntil}. Every router's date is in the list below.` : `Your next bill is on ${paidUntil}.`}
        />
        <Figure label="Your rate" value={rate} tip={free ? "Nothing to pay right now. This starts when charging starts, after a free period." : flat ? "For each router, each month." : "Of the vouchers you sell. No sales, nothing to pay."} />
        <Figure label={overdue || flat ? "To pay now" : "So far this month"} value={<span data-testid="owed">{owedText}</span>} tone={!free && (overdue || dueRouters > 0) ? "bad" : undefined} />
        <Figure label="Total paid" value={paidText} tip="Everything you have paid HotspotPro. The list is under Payment history below." />
      </div>

      {routers.length > 0 && billing && (
        <Section icon={CalendarClock} title="Your routers" tip="Each router has its own date. Only a router that is not paid is switched off.">
          <ul data-testid="router-subscriptions" className="divide-y divide-line-soft">
            {routers.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-2.5 text-sm">
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: r.locked ? "#dc2626" : r.mode === "grace" ? "#d97706" : "#16a34a" }} />
                <span className="min-w-0 flex-1 truncate font-semibold text-ink">{r.name}</span>
                <span className={r.locked ? "font-semibold text-red-600" : "text-ink-2"}>
                  {r.locked ? `Switched off, was due ${formatAccessDate(r.untilMs)}` : r.mode === "grace" ? `Pay before ${formatAccessDate(r.graceEndsMs)}` : `${r.mode === "trial" ? "Free until" : "Paid until"} ${formatAccessDate(r.untilMs)}`}
                </span>
                <button type="button" onClick={() => openRenew([r.id])} className="rounded-lg border border-line-strong px-3 py-1.5 text-xs font-bold text-ink hover:bg-soft">Pay</button>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {!free && bill && billing && (
        <Section icon={Sparkles} title={flat ? "Your next bill" : "Your bill so far"} tip={flat ? "One month for all your routers. You can also pay for only some of them." : "It grows with your sales until the bill date. A bill under 1 waits for the next month."}>
          {bill.lines.length > 0 ? <BillLines bill={bill} currency={billing.currency} /> : <p className="text-sm text-muted">Nothing to pay yet.</p>}
          {billing.share && !billing.share.counted && !flat && <p className="mt-3 text-sm text-ink-2">You sell in another currency than HotspotPro is paid in ({billing.currency}), so your sales are not counted here.</p>}
        </Section>
      )}

      <Section icon={Calendar} title="Dates">
        <div className="grid gap-4 sm:grid-cols-3">
          <Row label="Member since" value={memberSince} />
          <Row label={flat ? "Next payment due" : "Next bill"} value={free ? "None while free" : paidUntil} />
          <Row label="Extra time to pay" value="7 days" tip={flat ? "After the due date, before that router is switched off." : "After the due date, before the Wi-Fi is switched off."} />
        </div>
      </Section>

      <Section icon={BarChart3} title="Account summary" tip="Your voucher sales, worked out from the vouchers sold, next to what you have paid HotspotPro.">
        <div className="grid gap-4 sm:grid-cols-3">
          <Row label="Sales this month" value={money(month.monthSales)} />
          <Row label="Total sales" value={money(allTime.shown.sales)} />
          <Row label="Paid to HotspotPro" value={paidText} />
        </div>
      </Section>

      <AutoRenewCard hidden={free} onRenew={() => openRenew()} />

      {/* Payment history */}
      <article className="overflow-hidden rounded-2xl border border-line bg-surface" data-testid="payment-history">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
          <div>
            <h3 className="flex items-center gap-1.5 text-base font-bold text-ink">
              Payment history
              <InfoTip label="About payment history">Every payment you have made to HotspotPro.</InfoTip>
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
                    <span className="ml-2 text-xs text-muted">{p.what ?? plural(p.months, "month")}</span>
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

      {renewOpen && <RenewSubscriptionModal routerIds={payFor} onClose={() => setRenewOpen(false)} />}
    </PaymentTabs>
  );
}
