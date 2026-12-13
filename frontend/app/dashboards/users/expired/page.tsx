"use client";

// Expired users: customers whose voucher ran out (time or data finished). Built from the vouchers themselves,
// so it is a real list, filterable by the day their voucher ended.

import Link from "next/link";
import { useState } from "react";
import { Clock, Search } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { BackLink } from "@/components/dashboard/shared/BackLink";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { UsersNavTabs } from "@/components/dashboard/active-users/UsersNavTabs";
import { PeriodPicker, newPeriod, selBounds, type PeriodSel } from "@/components/dashboard/routers/detail/PeriodPicker";
import { isUsedUp } from "@/components/dashboard/vouchers/usedUp";
import { voucherUsageHref } from "@/components/dashboard/active-users/ActiveUserActionsMenu";

function formatBytes(bytes?: number) {
  if (!bytes) return "—";
  const gb = bytes / 1024 ** 3;
  if (gb >= 1) return `${gb.toFixed(2)} GB`;
  return `${Math.round(bytes / 1024 ** 2)} MB`;
}

export default function ExpiredUsersPage() {
  const { vouchers } = useDashboard();
  const [nowMs] = useState(() => Date.now());
  const [period, setPeriod] = useState<PeriodSel>(() => newPeriod("all"));
  const [query, setQuery] = useState("");

  // When it ended: the server's end time, else when it was used.
  const endedAt = (v: (typeof vouchers)[number]) => v.expiresAtMs ?? v.usedAtMs ?? v.generatedAtMs;
  const all = vouchers.filter((v) => isUsedUp(v, nowMs)).sort((a, b) => endedAt(b) - endedAt(a));
  const bounds = selBounds(period, nowMs, 0);
  const q = query.trim().toLowerCase();
  const shown = all.filter((v) => {
    if (period.id !== "all") {
      const t = endedAt(v);
      if (t < bounds.start || t >= bounds.end) return false;
    }
    if (!q) return true;
    return [v.code, v.packageName, v.redeemerPhone ?? "", v.usedByCustomerId ?? ""].some((s) => s.toLowerCase().includes(q));
  });

  return (
    <section className="w-full">
      <BackLink />
      <h1 className="mb-4 flex items-center gap-2 text-3xl font-black tracking-tight text-ink md:text-4xl">
        Expired Users
        <InfoTip label="About expired users">
          Customers whose voucher has run out: its time finished or its data was used up. They can&apos;t get online with it any
          more. The same vouchers show under Vouchers → Used up, where you can move them to the Trash.
        </InfoTip>
      </h1>

      <UsersNavTabs />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <label className="flex h-9 items-center gap-2 rounded-lg border border-line bg-surface px-2.5 text-sm">
          <Search size={14} className="text-faint" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search code, phone or package"
            data-testid="expired-search"
            className="w-52 bg-transparent outline-none placeholder:text-faint"
          />
        </label>
        <span className="text-sm text-muted" data-testid="expired-count">
          {shown.length} expired
        </span>
        <div className="ml-auto">
          <PeriodPicker value={period} onChange={setPeriod} nowMs={nowMs} align="end" testId="expired-period" inline />
        </div>
      </div>

      <article className="overflow-hidden rounded-2xl border border-line bg-surface">
        {shown.length === 0 ? (
          <div className="px-5 py-14 text-center" data-testid="expired-empty">
            <Clock size={28} className="mx-auto text-faint" />
            <p className="mt-2 text-sm font-semibold text-ink">{all.length === 0 ? "No expired users yet" : "Nothing in this period"}</p>
            <p className="mt-0.5 text-xs text-muted">
              {all.length === 0 ? "When a customer's voucher runs out, they show up here." : "Pick another date or All."}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm" data-testid="expired-table">
              <thead className="bg-soft/40 text-[11px] font-bold uppercase tracking-wide text-faint">
                <tr>
                  <th className="px-4 py-2.5">Voucher</th>
                  <th className="px-4 py-2.5">Customer</th>
                  <th className="px-4 py-2.5">Package</th>
                  <th className="px-4 py-2.5">Data used</th>
                  <th className="px-4 py-2.5">Ended</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line-soft">
                {shown.map((v) => (
                  <tr key={v.code}>
                    <td className="px-4 py-2.5">
                      <Link href={voucherUsageHref(v.code)} className="font-mono font-semibold text-ink hover:underline">
                        {v.code}
                      </Link>
                    </td>
                    <td className="px-4 py-2.5 text-ink-2">{v.redeemerPhone ?? v.usedByCustomerId ?? "—"}</td>
                    <td className="px-4 py-2.5 text-ink-2">{v.packageName}</td>
                    <td className="px-4 py-2.5 text-ink-2">{formatBytes(v.bytesUsed)}</td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-muted">
                      {new Date(endedAt(v)).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </article>
    </section>
  );
}
