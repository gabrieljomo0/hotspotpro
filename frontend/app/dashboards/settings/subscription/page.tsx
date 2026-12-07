"use client";

import { sym, money } from "@/components/dashboard/shared/currency";
import { useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import {
  CalendarClock,
  CheckCircle2,
  CreditCard,
  Sparkles,
  Calendar,
  Clock,
  ChevronDown,
  BarChart3,
  FileText,
  Search,
  ExternalLink,
} from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { SettingsTabs } from "@/components/dashboard/settings/SettingsTabs";
import { BackLink } from "@/components/dashboard/shared/BackLink";
import { useCommissionFigures } from "@/components/dashboard/settings/useCommissionFigures";
import { billingMoney, paymentChannel, paymentTotals, useBilling } from "@/components/dashboard/shared/useBilling";
import { accessStatusLabel, formatAccessDate, useAccess } from "@/components/dashboard/shared/useAccess";
import { AutoRenewCard } from "@/components/dashboard/settings/AutoRenewCard";

// Only needed once "Renew / Pay Ahead" is clicked.
const RenewSubscriptionModal = dynamic(
  () => import("@/components/dashboard/settings/RenewSubscriptionModal").then((m) => m.RenewSubscriptionModal),
  { ssr: false },
);

function StatCard({
  label,
  value,
  hint,
  hintClass = "text-emerald-600",
}: {
  label: string;
  value: string;
  hint: string;
  hintClass?: string;
}) {
  return (
    <div className="rounded-2xl border border-[#e6e6e6] bg-white p-5 shadow-[0_8px_24px_rgba(26,26,26,0.06)]">
      <p className="text-xs font-semibold text-[#737373]">{label}</p>
      <p className="mt-1 text-2xl font-black text-[#1a1a1a]">{value}</p>
      <p className={`mt-1 text-xs font-semibold ${hintClass}`}>{hint}</p>
    </div>
  );
}

export default function SubscriptionBillingPage() {
  const { subscription } = useDashboard();
  const [renewOpen, setRenewOpen] = useState(false);
  // Sales worked out from the real vouchers; fee and payments from the server (Paystack).
  const month = useCommissionFigures("this-month");
  const allTime = useCommissionFigures("all");
  const billing = useBilling();
  const fee = billing?.monthlyFee ?? subscription.monthlyFee;
  const feeText = billing ? billingMoney(fee, billing.currency) : `${sym()} ${fee.toFixed(2)}`;
  const totals = paymentTotals(billing);
  const paidText = billing ? billingMoney(totals.total, billing.currency) : "…";
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [query, setQuery] = useState("");
  // The real subscription period, kept by the server. When it runs out the captive portal is deactivated.
  const access = useAccess();
  const status = accessStatusLabel(access);
  const paidUntil = access ? formatAccessDate(access.untilMs) : "…";
  const daysLeft = access?.daysLeft ?? 0;
  const memberSince = access?.memberSince ? formatAccessDate(Date.parse(access.memberSince)) : subscription.memberSince;
  const warn = !!access && (access.locked || access.mode === "grace" || daysLeft <= 7);
  const graceLeft = access?.graceDaysLeft ?? 0;

  const visibleHistory = (billing?.payments ?? []).filter((entry) => {
    if (!query) return true;
    const q = query.toLowerCase();
    return entry.reference.toLowerCase().includes(q) || entry.channel.toLowerCase().includes(q);
  });

  return (
    <section className="w-full">
      <BackLink />
      <SettingsTabs activeTab="subscription" />

      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="mb-1 text-3xl font-bold tracking-tight md:text-4xl">Billing &amp; Subscription</h2>
          <p className="max-w-2xl text-sm text-[#737373] md:text-base">
            Manage your monthly subscription and payment history.
          </p>
        </div>
          <button
            type="button"
            data-testid="renew-button"
            onClick={() => setRenewOpen(true)}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-600"
          >
            <CalendarClock size={16} />
            Renew / Pay Ahead
          </button>
      </div>

      {access && (
        <div
          data-testid="access-banner"
          className={`mb-5 rounded-2xl border px-5 py-4 text-sm ${access.locked ? "border-red-200 bg-red-50 text-red-800" : warn ? "border-amber-200 bg-amber-50 text-amber-900" : "border-emerald-200 bg-emerald-50 text-emerald-900"}`}
        >
          <p className="font-bold">
            {access.locked
              ? "Your subscription has run out. Your Wi-Fi is deactivated."
              : access.mode === "grace"
                ? `Your subscription ended on ${paidUntil}. Renew within ${graceLeft} day${graceLeft === 1 ? "" : "s"} to keep your Wi-Fi on.`
                : access.mode === "trial"
                ? `Free trial: ${daysLeft} day${daysLeft === 1 ? "" : "s"} left (until ${paidUntil}).`
                : `Paid until ${paidUntil}: ${daysLeft} day${daysLeft === 1 ? "" : "s"} left.`}
          </p>
          <p className="mt-0.5">
            {access.locked
              ? "Customers on your captive portal see \"Service deactivated, contact support\" and nobody can connect. Renew to switch it back on; routers turn on again at their next check-in."
              : "When the days run out you get 7 more days to renew. After that your captive portal is deactivated: customers are told to contact support and nobody can connect until you renew."}
          </p>
        </div>
      )}

      <AutoRenewCard onRenew={() => setRenewOpen(true)} />

      <div className="mb-5 grid gap-4 sm:grid-cols-3">
        <StatCard
          label="Subscription Status"
          value={status}
          hint={access?.locked ? "Wi-Fi deactivated. Renew to turn it back on" : access?.mode === "grace" ? `${graceLeft} day${graceLeft === 1 ? "" : "s"} left to renew` : access?.mode === "trial" ? "Free trial" : "Your subscription is active ✓"}
          hintClass={access?.locked ? "text-red-600" : warn ? "text-amber-600" : "text-emerald-600"}
        />
        <StatCard
          label="Subscription"
          value={`${daysLeft} day${daysLeft === 1 ? "" : "s"} remaining`}
          hint={access?.locked ? `Ran out on ${paidUntil}` : `Paid until ${paidUntil}`}
          hintClass={warn ? "text-amber-600" : "text-emerald-600"}
        />
        <StatCard
          label="Balance Due"
          value={access?.locked ? feeText : money(0)}
          hint={access?.locked ? "Renew at least one month" : "All paid up! ✓"}
          hintClass={access?.locked ? "text-red-600" : "text-emerald-600"}
        />
        <StatCard
          label="This Month Sales"
          value={money(month.monthSales)}
          hint="Voucher revenue this month ↗"
          hintClass="text-emerald-600"
        />
        <StatCard
          label="Total Sales"
          value={money(allTime.shown.sales)}
          hint="All-time voucher revenue"
          hintClass="text-blue-600"
        />
        <StatCard
          label="Monthly Fee"
          value={feeText}
          hint="Flat monthly fee"
        />
      </div>

      {/* Subscription Details */}
      <article className="mb-5 rounded-2xl border border-[#e6e6e6] bg-white p-6 shadow-[0_8px_24px_rgba(26,26,26,0.06)]">
        <div className="mb-5 flex items-center gap-2">
          <Sparkles size={16} className="text-[#1a1a1a]" />
          <div>
            <h3 className="text-base font-bold text-[#1a1a1a]">Subscription Details</h3>
            <p className="text-xs text-[#737373]">Your current subscription plan and billing information</p>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-[#f4f4f4] p-4">
            <p className="mb-3 text-xs font-bold uppercase tracking-wide text-[#a3a3a3]">Account Status</p>
            <p className="mb-1 text-xs font-semibold text-[#737373]">Status</p>
            <span className={`mb-3 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold ${access?.locked ? "bg-red-100 text-red-700" : "bg-emerald-100 text-emerald-700"}`}>
              <CheckCircle2 size={11} />
              {status}
            </span>
            <p className="mb-1 text-xs font-semibold text-[#737373]">Member Since</p>
            <p className="flex items-center gap-1.5 text-sm text-[#1a1a1a]">
              <Calendar size={13} className="text-[#a3a3a3]" />
              {memberSince}
            </p>
          </div>

          <div className="rounded-xl border border-[#f4f4f4] p-4">
            <p className="mb-3 text-xs font-bold uppercase tracking-wide text-[#a3a3a3]">Monthly Fee</p>
            <p className="mb-1 text-xs font-semibold text-[#737373]">Fee</p>
            <p className="mb-3 flex items-center gap-1.5 text-sm font-bold text-[#1a1a1a]">
              <CreditCard size={13} className="text-[#a3a3a3]" />{feeText}
            </p>
            <p className="mb-1 text-xs font-semibold text-[#737373]">Billing Model</p>
            <span className="mb-3 inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-bold text-emerald-700">
              <CheckCircle2 size={11} />
              Subscription
            </span>
            <p className="mb-1 text-xs font-semibold text-[#737373]">Info</p>
            <p className="text-xs text-[#1a1a1a]">Flat monthly fee - no commission on sales</p>
          </div>

          <div className="rounded-xl border border-[#f4f4f4] p-4">
            <p className="mb-3 text-xs font-bold uppercase tracking-wide text-[#a3a3a3]">Subscription Period</p>
            <p className="mb-1 text-xs font-semibold text-[#737373]">Paid Until</p>
            <p className="mb-3 flex items-center gap-1.5 text-sm font-bold text-[#1a1a1a]">
              <CheckCircle2 size={13} className="text-emerald-500" />
              {paidUntil}
            </p>
            <p className="mb-1 text-xs font-semibold text-[#737373]">Days Remaining</p>
            <span data-testid="days-remaining" className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold ${warn ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-700"}`}>
              {daysLeft} days
            </span>
          </div>
        </div>
      </article>

      {/* Billing Cycle */}
      <article className="mb-5 rounded-2xl border border-[#e6e6e6] bg-white p-6 shadow-[0_8px_24px_rgba(26,26,26,0.06)]">
        <div className="mb-5 flex items-center gap-2">
          <Calendar size={16} className="text-[#1a1a1a]" />
          <div>
            <h3 className="text-base font-bold text-[#1a1a1a]">Billing Cycle</h3>
            <p className="text-xs text-[#737373]">Your monthly billing schedule</p>
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <p className="mb-1 text-xs font-semibold text-[#737373]">Billing Day</p>
            <p className="flex items-center gap-1.5 text-sm font-bold text-[#1a1a1a]">
              <Calendar size={13} className="text-emerald-500" />
              {access ? `Day ${new Date(access.untilMs).getDate()} of each month` : "…"}
            </p>
          </div>
          <div>
            <p className="mb-1 text-xs font-semibold text-[#737373]">Next Billing Date</p>
            <p className="flex items-center gap-1.5 text-sm font-bold text-[#1a1a1a]">
              <Clock size={13} className="text-[#a3a3a3]" />
              {paidUntil}
            </p>
            <p className="mt-0.5 text-xs text-[#a3a3a3]">Renew before this date to keep your Wi-Fi on</p>
          </div>
          <div>
            <p className="mb-1 text-xs font-semibold text-[#737373]">Grace Period</p>
            <p className="flex items-center gap-1.5 text-sm font-bold text-[#1a1a1a]">
              <CheckCircle2 size={13} className="text-emerald-500" />
              7 days
            </p>
            <p className="mt-0.5 text-xs text-[#a3a3a3]">Time to renew after the end date, before the Wi-Fi is deactivated</p>
          </div>
        </div>
      </article>

      {/* Account Summary (collapsible) */}
      <article className="mb-5 overflow-hidden rounded-2xl border border-[#e6e6e6] bg-white shadow-[0_8px_24px_rgba(26,26,26,0.06)]">
        <button
          type="button"
          onClick={() => setSummaryOpen((c) => !c)}
          className="flex w-full items-center justify-between px-6 py-5"
        >
          <span className="flex items-center gap-2">
            <BarChart3 size={16} className="text-[#1a1a1a]" />
            <span className="text-base font-bold text-[#1a1a1a]">Account Summary</span>
          </span>
          <ChevronDown size={16} className={`text-[#a3a3a3] transition-transform ${summaryOpen ? "rotate-180" : ""}`} />
        </button>
        {summaryOpen && (
          <div className="grid gap-4 border-t border-[#f4f4f4] p-6 sm:grid-cols-3">
            <div className="rounded-xl bg-[#ffffff] p-4">
              <p className="text-xs font-semibold text-[#737373]">This Month Sales</p>
              <p className="mt-1 text-lg font-black text-[#1a1a1a]">
                {money(month.monthSales)}
              </p>
            </div>
            <div className="rounded-xl bg-[#ffffff] p-4">
              <p className="text-xs font-semibold text-[#737373]">Total Sales</p>
              <p className="mt-1 text-lg font-black text-[#1a1a1a]">
                {money(allTime.shown.sales)}
              </p>
            </div>
            <div className="rounded-xl bg-[#ffffff] p-4">
              <p className="text-xs font-semibold text-[#737373]">Total Paid To HotspotPro</p>
              <p className="mt-1 text-lg font-black text-[#1a1a1a]">{paidText}</p>
            </div>
          </div>
        )}
      </article>

      {/* Payment History */}
      <article className="mb-5 rounded-2xl border border-[#e6e6e6] bg-white p-6 shadow-[0_8px_24px_rgba(26,26,26,0.06)]">
        <div className="mb-5 flex items-center gap-2">
          <CreditCard size={16} className="text-[#1a1a1a]" />
          <div>
            <h3 className="text-base font-bold text-[#1a1a1a]">Payment History</h3>
            <p className="text-xs text-[#737373]">Your subscription payment records</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap gap-8">
            <div>
              <p className="text-xs font-semibold text-[#737373]">Total Paid</p>
              <p className="flex items-center gap-1.5 text-sm font-bold text-[#1a1a1a]">
                <CreditCard size={13} className="text-[#a3a3a3]" />{paidText}
              </p>
            </div>
            <div>
              <p className="text-xs font-semibold text-[#737373]">Successful Payments</p>
              <p className="flex items-center gap-1.5 text-sm font-bold text-[#1a1a1a]">
                <CheckCircle2 size={13} className="text-emerald-500" />
                {totals.count} payment{totals.count === 1 ? "" : "s"}
              </p>
            </div>
            <div>
              <p className="text-xs font-semibold text-[#737373]">Last Payment</p>
              <p className="flex items-center gap-1.5 text-sm font-bold text-[#1a1a1a]">
                <Calendar size={13} className="text-[#a3a3a3]" />
                {totals.last ? formatAccessDate(Date.parse(totals.last.at)) : "—"}
              </p>
            </div>
          </div>
          <Link
            href="/dashboards/settings/payment-history"
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#e6e6e6] bg-white px-4 py-2.5 text-sm font-bold text-[#525252] hover:bg-[#ffffff]"
          >
            <ExternalLink size={14} />
            View Full History
          </Link>
        </div>
      </article>

      {/* Billing History */}
      <article className="overflow-hidden rounded-2xl border border-[#e6e6e6] bg-white shadow-[0_8px_24px_rgba(26,26,26,0.06)]">
        <div className="flex items-center gap-2 border-b border-[#e6e6e6] px-6 py-5">
          <FileText size={16} className="text-[#1a1a1a]" />
          <div>
            <h3 className="text-base font-bold text-[#1a1a1a]">Billing History</h3>
            <p className="text-xs text-[#737373]">Record of subscription payments</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 px-5 py-4">
          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#a3a3a3]" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search"
              className="h-10 w-56 rounded-lg border border-[#e6e6e6] bg-white pl-8 pr-3 text-sm outline-none focus:border-[#1a1a1a]"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-[#ffffff] text-xs text-[#737373]">
              <tr>
                <th className="px-4 py-3 font-semibold">Date</th>
                <th className="px-4 py-3 font-semibold">Reference</th>
                <th className="px-4 py-3 font-semibold">Method</th>
                <th className="px-4 py-3 font-semibold">Amount</th>
                <th className="px-4 py-3 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#f4f4f4]">
              {visibleHistory.map((entry) => (
                <tr key={entry.reference} className="hover:bg-[#ffffff]">
                  <td className="px-4 py-3 text-[#525252]">{new Date(entry.at).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}</td>
                  <td className="px-4 py-3 font-mono text-xs text-[#1a1a1a]">{entry.reference}</td>
                  <td className="px-4 py-3">
                    <span className="rounded-full border border-[#e6e6e6] px-2.5 py-1 text-xs font-semibold text-[#525252]">
                      {paymentChannel(entry.channel)}{entry.auto ? " (auto)" : ""}
                    </span>
                  </td>
                  <td className="px-4 py-3 font-semibold text-[#1a1a1a]">{billingMoney(entry.amount, entry.currency)}</td>
                  <td className="px-4 py-3">
                    <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-bold text-emerald-700">completed</span>
                  </td>
                </tr>
              ))}
              {visibleHistory.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-sm text-[#a3a3a3]">
                    {billing?.payments.length ? "No payments match your search." : "No payments yet."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#e6e6e6] px-5 py-3 text-sm text-[#737373]">
          <span>
            Showing {visibleHistory.length} result{visibleHistory.length === 1 ? "" : "s"}
          </span>
        </div>
      </article>

      {renewOpen && <RenewSubscriptionModal onClose={() => setRenewOpen(false)} />}
    </section>
  );
}
