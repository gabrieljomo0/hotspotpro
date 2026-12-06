"use client";

import { sym, money } from "@/components/dashboard/shared/currency";
import { useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import {
  CalendarClock,
  CheckCircle2,
  TrendingUp,
  CreditCard,
  Sparkles,
  Calendar,
  Clock,
  ChevronDown,
  BarChart3,
  FileText,
  Search,
  Filter,
  ExternalLink,
} from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { SettingsTabs } from "@/components/dashboard/settings/SettingsTabs";
import { BackLink } from "@/components/dashboard/shared/BackLink";
import { BillingModelChooser } from "@/components/dashboard/settings/BillingModelChooser";
import { CommissionSection } from "@/components/dashboard/settings/CommissionSection";
import { PayCommissionModal } from "@/components/dashboard/settings/PayCommissionModal";
import { useCommissionFigures } from "@/components/dashboard/settings/useCommissionFigures";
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
  const [payOpen, setPayOpen] = useState(false);
  const isCommission = subscription.billingModel === "Commission";
  const fig = useCommissionFigures("this-month");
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

  const visibleHistory = subscription.billingHistory.filter((entry) => {
    if (!query) return true;
    const q = query.toLowerCase();
    return entry.reference.toLowerCase().includes(q) || entry.method.toLowerCase().includes(q);
  });

  return (
    <section className="w-full">
      <BackLink />
      <SettingsTabs activeTab="subscription" />

      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="mb-1 text-3xl font-bold tracking-tight md:text-4xl">Billing &amp; Subscription</h2>
          <p className="max-w-2xl text-sm text-[#737373] md:text-base">
            {isCommission
              ? "You pay a share of each router's sales. See what you owe and your payment history."
              : "Manage your monthly subscription and payment history."}
          </p>
        </div>
        {isCommission ? (
          <button
            type="button"
            data-testid="pay-commission"
            onClick={() => setPayOpen(true)}
            disabled={fig.balanceDue <= 0}
            className="inline-flex items-center gap-2 rounded-xl bg-[#1a1a1a] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#111111] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <CreditCard size={16} />
            Pay commission
          </button>
        ) : (
          <button
            type="button"
            data-testid="renew-button"
            onClick={() => setRenewOpen(true)}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-600"
          >
            <CalendarClock size={16} />
            Renew / Pay Ahead
          </button>
        )}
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

      <BillingModelChooser />

      {isCommission ? (
        <div data-testid="commission-stats" className="mb-5 grid gap-4 sm:grid-cols-3">
          <StatCard label="Account Status" value={subscription.status} hint={`Your account is ${subscription.status.toLowerCase()} ✓`} />
          <StatCard label="Commission Rate" value={`${subscription.commissionRate}%`} hint="Of each router's voucher sales" hintClass="text-blue-600" />
          <StatCard
            label="Balance Due"
            value={money(fig.balanceDue)}
            hint={fig.balanceDue > 0 ? "Commission earned and not yet paid" : "All paid up! ✓"}
            hintClass={fig.balanceDue > 0 ? "text-amber-600" : "text-emerald-600"}
          />
          <StatCard label="Sales This Month" value={money(fig.monthSales)} hint="Voucher revenue this month ↗" />
          <StatCard label="Commission This Month" value={money(fig.monthCommission)} hint={`${subscription.commissionRate}% of this month's sales`} hintClass="text-blue-600" />
          <StatCard label="Commission Paid" value={money(subscription.commissionPaid)} hint="Paid since you switched to commission" hintClass="text-blue-600" />
        </div>
      ) : (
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
          value={money(access?.locked ? subscription.monthlyFee : 0)}
          hint={access?.locked ? "Renew at least one month" : "All paid up! ✓"}
          hintClass={access?.locked ? "text-red-600" : "text-emerald-600"}
        />
        <StatCard
          label="This Month Sales"
          value={`${sym()} ${subscription.thisMonthSales.toLocaleString(undefined, { minimumFractionDigits: 2 })}`}
          hint="Voucher revenue this month ↗"
          hintClass="text-emerald-600"
        />
        <StatCard
          label="Total Sales"
          value={`${sym()} ${subscription.totalSales.toLocaleString(undefined, { minimumFractionDigits: 2 })}`}
          hint="All-time voucher revenue"
          hintClass="text-blue-600"
        />
        <StatCard
          label="Monthly Fee"
          value={`${sym()} ${subscription.monthlyFee.toFixed(2)}`}
          hint="No balance due ✓"
        />
      </div>
      )}

      {isCommission ? (
        <CommissionSection />
      ) : (
        <>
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
              <CreditCard size={13} className="text-[#a3a3a3]" />{sym()} {subscription.monthlyFee.toFixed(2)}
            </p>
            <p className="mb-1 text-xs font-semibold text-[#737373]">Billing Model</p>
            <span className="mb-3 inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-bold text-emerald-700">
              <CheckCircle2 size={11} />
              {subscription.billingModel}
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

        </>
      )}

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
                {sym()} {subscription.thisMonthSales.toLocaleString(undefined, { minimumFractionDigits: 2 })}
              </p>
            </div>
            <div className="rounded-xl bg-[#ffffff] p-4">
              <p className="text-xs font-semibold text-[#737373]">Total Sales</p>
              <p className="mt-1 text-lg font-black text-[#1a1a1a]">
                {sym()} {subscription.totalSales.toLocaleString(undefined, { minimumFractionDigits: 2 })}
              </p>
            </div>
            <div className="rounded-xl bg-[#ffffff] p-4">
              <p className="text-xs font-semibold text-[#737373]">Total Paid To HotspotPro</p>
              <p className="mt-1 text-lg font-black text-[#1a1a1a]">{sym()} {subscription.totalPaid.toFixed(2)}</p>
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
                <CreditCard size={13} className="text-[#a3a3a3]" />{sym()} {subscription.totalPaid.toFixed(2)}
              </p>
            </div>
            <div>
              <p className="text-xs font-semibold text-[#737373]">Successful Payments</p>
              <p className="flex items-center gap-1.5 text-sm font-bold text-[#1a1a1a]">
                <CheckCircle2 size={13} className="text-emerald-500" />
                {subscription.successfulPayments} payments
              </p>
            </div>
            <div>
              <p className="text-xs font-semibold text-[#737373]">Last Payment</p>
              <p className="flex items-center gap-1.5 text-sm font-bold text-[#1a1a1a]">
                <Calendar size={13} className="text-[#a3a3a3]" />
                {subscription.lastPaymentDate ?? "—"}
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
          <button type="button" className="rounded-lg border border-[#e6e6e6] p-2.5 text-[#525252] hover:bg-[#ffffff]">
            <Filter size={16} />
          </button>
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
                <tr key={entry.id} className="hover:bg-[#ffffff]">
                  <td className="px-4 py-3 text-[#525252]">{entry.date}</td>
                  <td className="px-4 py-3 font-mono text-xs text-[#1a1a1a]">{entry.reference}</td>
                  <td className="px-4 py-3">
                    <span className="rounded-full border border-[#e6e6e6] px-2.5 py-1 text-xs font-semibold text-[#525252]">
                      {entry.method}
                    </span>
                  </td>
                  <td className="px-4 py-3 font-semibold text-[#1a1a1a]">{sym()} {entry.amount.toFixed(2)}</td>
                  <td className="px-4 py-3">
                    <span
                      className={`rounded-full px-2.5 py-1 text-xs font-bold ${
                        entry.status === "completed"
                          ? "bg-emerald-100 text-emerald-700"
                          : entry.status === "pending"
                            ? "bg-amber-100 text-amber-700"
                            : "bg-red-100 text-red-700"
                      }`}
                    >
                      {entry.status}
                    </span>
                  </td>
                </tr>
              ))}
              {visibleHistory.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-sm text-[#a3a3a3]">
                    No billing history matches your search.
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
          <label className="flex items-center gap-2 text-xs">
            Per page
            <select defaultValue={10} className="rounded-lg border border-[#e6e6e6] bg-white px-2 py-1.5 text-xs outline-none focus:border-[#1a1a1a]">
              <option value={10}>10</option>
              <option value={25}>25</option>
            </select>
          </label>
        </div>
      </article>

      {renewOpen && <RenewSubscriptionModal onClose={() => setRenewOpen(false)} />}
      {payOpen && <PayCommissionModal onClose={() => setPayOpen(false)} />}
    </section>
  );
}
