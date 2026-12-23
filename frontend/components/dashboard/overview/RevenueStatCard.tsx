"use client";

import { isPaidSale, saleAmount } from "@/components/dashboard/shared/sale";
import { sym } from "@/components/dashboard/shared/currency";
import Link from "next/link";
import { Banknote, Ticket, Package as PackageIcon } from "lucide-react";

import { useDashboard } from "../context/DashboardContext";
import { useDashboardScope } from "./useDashboardScope";
import { inPeriod, periodLabel, periodWindow, type RevenuePeriod } from "../agents/directory/revenuePeriod";
import { saleTimeMs } from "../agents/agentLedger";
import { isoDay } from "../routers/detail/PeriodPicker";

/** The Vouchers page, showing the vouchers sold in the dashboard's period. */
function soldVouchersHref(period: RevenuePeriod, nowMs = Date.now()) {
  const q = (size: string, extra: Record<string, string> = {}) =>
    `/dashboards/vouchers?${new URLSearchParams({ by: "sold", size, ...extra }).toString()}`;
  switch (period.kind) {
    case "today":
      return q("day", { day: isoDay(nowMs) });
    case "yesterday":
      return q("day", { day: isoDay(nowMs - 86400000) });
    case "day":
      return q("day", { day: period.day });
    case "week":
      return q("week", { day: isoDay(nowMs) });
    case "week-pick":
      return q("week", { day: period.day });
    case "month":
      return q("month", { day: isoDay(nowMs) });
    case "month-pick":
      return q("month", { day: `${period.month}-01` });
    case "year":
      return q("year", { day: isoDay(nowMs) });
    case "year-pick":
      return q("year", { day: period.day });
    case "all":
      return q("all");
    default: {
      const w = periodWindow(period);
      if (!w || w.startMs === null || w.endMs === null) return q("all");
      return q("custom", { from: isoDay(w.startMs), to: isoDay(w.endMs - 1) });
    }
  }
}

function parsePrice(price: string | number | null | undefined): number {
  if (typeof price === "number") return Number.isFinite(price) ? price : 0;
  const match = String(price ?? "").match(/[\d,.]+/);
  return match ? parseFloat(match[0].replace(/,/g, "")) : 0;
}

export function RevenueStatCard() {
  const { dashboardPeriod, packages, pppoeCustomers } = useDashboard();
  // Only the vouchers inside the dashboard filter (everything, by default).
  const { sales } = useDashboardScope();
  const label = `Revenue · ${periodLabel(dashboardPeriod)}`;

  const priceByPackage = Object.fromEntries(packages.map((p) => [p.name, parsePrice(p.price)]));
  const packageTypeByName = Object.fromEntries(
    packages.map((p) => [p.name, p.hotspotEnabled ? "voucher" : p.pppoeEnabled ? "package" : "voucher"]),
  );

  // Sales inside the dashboard period (revenue day and week start from Revenue Settings).
  const soldInRange = sales.filter((v) => isPaidSale(v) && inPeriod(saleTimeMs(v), dashboardPeriod));

  let voucherRevenue = 0;
  let packageRevenue = 0;
  soldInRange.forEach((v) => {
    const amount = saleAmount(v, priceByPackage);
    if (packageTypeByName[v.packageName] === "package") {
      packageRevenue += amount;
    } else {
      voucherRevenue += amount;
    }
  });
  // PPPoE customers' monthly payments, recorded on the PPPoE page.
  for (const c of pppoeCustomers) for (const p of c.payments ?? []) if (inPeriod(p.atMs, dashboardPeriod)) packageRevenue += Number(p.amount) || 0;
  const total = voucherRevenue + packageRevenue;

  return (
    <Link
      href={soldVouchersHref(dashboardPeriod)}
      data-testid="revenue-card"
      title="See the vouchers sold in this period, with the time of each sale"
      className="min-h-[150px] rounded-2xl border border-line bg-surface p-5 shadow-[0_8px_24px_rgba(26,26,26,0.06)] transition-all duration-300 hover:-translate-y-1 hover:shadow-lg"
    >
      <div className="flex items-center gap-4">
        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-tint text-ink">
          <Banknote size={27} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-muted">{label}</p>
          <p className="mt-2 truncate text-2xl font-bold">{sym()} {total.toLocaleString()}</p>

          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
            <span className="inline-flex items-center gap-1 font-semibold text-blue-600">
              <Ticket size={11} />
              Vouchers: {sym()} {voucherRevenue.toLocaleString()}
            </span>
            <span className="inline-flex items-center gap-1 font-semibold text-emerald-600">
              <PackageIcon size={11} />
              PPPoE: {sym()} {packageRevenue.toLocaleString()}
            </span>
          </div>
        </div>
      </div>
    </Link>
  );
}
