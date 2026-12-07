"use client";

import { useState } from "react";
import {
  Calendar,
  CheckCircle2,
  CreditCard,
  FileText,
  Search,
  Hash,
} from "lucide-react";

import { billingMoney, paymentChannel, paymentTotals, useBilling } from "@/components/dashboard/shared/useBilling";
import { SettingsTabs } from "@/components/dashboard/settings/SettingsTabs";
import { BackLink } from "@/components/dashboard/shared/BackLink";

function formatRelativeTime(timestamp: number) {
  const diffMs = Date.now() - timestamp;
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

  if (diffDays <= 0) return "Today";
  if (diffDays === 1) return "Yesterday";
  if (diffDays < 7) return `${diffDays} days ago`;
  if (diffDays < 14) return "1 week ago";
  if (diffDays < 30) return `${Math.floor(diffDays / 7)} weeks ago`;
  if (diffDays < 60) return "1 month ago";
  return `${Math.floor(diffDays / 30)} months ago`;
}

export default function PaymentHistoryPage() {
  const billing = useBilling();
  const payments = billing?.payments ?? [];
  const totals = paymentTotals(billing);
  const show = (amount: number) => (billing ? billingMoney(amount, billing.currency) : "…");
  const [query, setQuery] = useState("");

  const now = new Date();
  const thisMonthLabel = now.toLocaleDateString("en-US", { month: "long", year: "numeric" });
  const thisMonthTotal = payments
    .filter((entry) => {
      const d = new Date(entry.at);
      return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
    })
    .reduce((sum, entry) => sum + entry.amount, 0);

  const visible = payments.filter((entry) => {
    if (!query) return true;
    const q = query.toLowerCase();
    return entry.reference.toLowerCase().includes(q) || paymentChannel(entry.channel).toLowerCase().includes(q);
  });

  return (
    <section className="w-full">
      <BackLink />
      <SettingsTabs activeTab="payment-history" />

      <div className="mb-6">
        <h2 className="mb-1 text-3xl font-bold tracking-tight md:text-4xl">Payment History</h2>
        <p className="max-w-2xl text-sm text-[#737373] md:text-base">
          Complete history of all subscription payments.
        </p>
      </div>

      <div className="mb-5 grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-[#e6e6e6] bg-white p-5 shadow-[0_8px_24px_rgba(26,26,26,0.06)]">
          <p className="text-xs font-semibold text-[#737373]">Total Paid</p>
          <p className="mt-1 text-2xl font-black text-[#1a1a1a]">{show(totals.total)}</p>
          <p className="mt-1 flex items-center gap-1.5 text-xs font-semibold text-emerald-600">
            <CreditCard size={12} />
            All time payments
          </p>
        </div>
        <div className="rounded-2xl border border-[#e6e6e6] bg-white p-5 shadow-[0_8px_24px_rgba(26,26,26,0.06)]">
          <p className="text-xs font-semibold text-[#737373]">This Month</p>
          <p className="mt-1 text-2xl font-black text-[#1a1a1a]">{show(thisMonthTotal)}</p>
          <p className="mt-1 flex items-center gap-1.5 text-xs font-semibold text-emerald-600">
            <Calendar size={12} />
            {thisMonthLabel}
          </p>
        </div>
        <div className="rounded-2xl border border-[#e6e6e6] bg-white p-5 shadow-[0_8px_24px_rgba(26,26,26,0.06)]">
          <p className="text-xs font-semibold text-[#737373]">Successful Payments</p>
          <p className="mt-1 text-2xl font-black text-[#1a1a1a]">{totals.count}</p>
          <p className="mt-1 flex items-center gap-1.5 text-xs font-semibold text-emerald-600">
            <CheckCircle2 size={12} />
            Completed transactions
          </p>
        </div>
      </div>

      <article className="overflow-hidden rounded-2xl border border-[#e6e6e6] bg-white shadow-[0_8px_24px_rgba(26,26,26,0.06)]">
        <div className="flex items-center gap-2 border-b border-[#e6e6e6] px-6 py-5">
          <FileText size={16} className="text-[#1a1a1a]" />
          <div>
            <h3 className="text-base font-bold text-[#1a1a1a]">All Payments</h3>
            <p className="text-xs text-[#737373]">Complete record of all your subscription payment transactions</p>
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
                <th className="px-4 py-4 font-semibold">Date</th>
                <th className="px-4 py-4 font-semibold">Reference</th>
                <th className="px-4 py-4 font-semibold">Amount</th>
                <th className="px-4 py-4 font-semibold">Method</th>
                <th className="px-4 py-4 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#f4f4f4]">
              {visible.map((entry) => (
                <tr key={entry.reference} className="hover:bg-[#ffffff]">
                  <td className="px-4 py-4">
                    <p className="flex items-center gap-1.5 font-semibold text-[#1a1a1a]">
                      <Calendar size={13} className="text-[#a3a3a3]" />
                      {new Date(entry.at).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}
                    </p>
                    <p className="mt-0.5 text-xs text-emerald-600">{formatRelativeTime(Date.parse(entry.at))}</p>
                  </td>
                  <td className="px-4 py-4">
                    <span className="inline-flex items-center gap-1 rounded-full border border-[#e6e6e6] bg-[#ffffff] px-2.5 py-1 font-mono text-xs text-[#525252]">
                      <Hash size={11} className="text-[#a3a3a3]" />
                      {entry.reference}
                    </span>
                  </td>
                  <td className="px-4 py-4 font-bold text-emerald-600">{billingMoney(entry.amount, entry.currency)}</td>
                  <td className="px-4 py-4">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-[#e6e6e6] bg-[#ffffff] px-2.5 py-1 text-xs font-semibold text-[#525252]">
                      <CreditCard size={11} className="text-[#a3a3a3]" />
                      {paymentChannel(entry.channel)}{entry.auto ? " (auto)" : ""}
                    </span>
                  </td>
                  <td className="px-4 py-4">
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-bold text-emerald-700">
                      <CheckCircle2 size={11} />
                      Completed
                    </span>
                  </td>
                </tr>
              ))}
              {visible.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-sm text-[#a3a3a3]">
                    {payments.length ? "No payments match your search." : "No payments yet. Payments you make to renew your subscription show here."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#e6e6e6] px-5 py-3 text-sm text-[#737373]">
          <span>
            Showing {visible.length} result{visible.length === 1 ? "" : "s"}
          </span>
        </div>
      </article>
    </section>
  );
}
