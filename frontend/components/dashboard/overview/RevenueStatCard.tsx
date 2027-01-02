"use client";

import { isPaidSale, saleAmount } from "@/components/dashboard/shared/sale";
import { sym } from "@/components/dashboard/shared/currency";
import { Banknote, Ticket, Package as PackageIcon } from "lucide-react";

import { usePortal } from "@/components/shared/portalView";
import { useDashboard } from "../context/DashboardContext";
import { StatCard } from "./StatCard";
import { useDashboardScope } from "./useDashboardScope";
import { inPeriod, periodLabel, periodQuery, periodWindow, type RevenuePeriod } from "../agents/directory/revenuePeriod";
import { saleTimeMs } from "../agents/agentLedger";
import { isoDay } from "../routers/detail/PeriodPicker";
import { keptBack, staffMenu, useMe } from "../shared/useMe";

/** The Vouchers page, showing the vouchers sold in the dashboard's period: for a system user without the Revenue pages. */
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
  const { sales, scope } = useDashboardScope();
  const me = useMe();
  const portal = usePortal();
  const noRevenuePage = staffMenu(me).hide.has("Revenue") || keptBack(me, "/dashboards/revenue");
  const picked = { site: scope.siteId, router: scope.routerIp, agent: scope.agentId };
  const boughtHref = `/dashboards/revenue?${new URLSearchParams({ tab: "vouchers", ...periodQuery(dashboardPeriod), ...Object.fromEntries(Object.entries(picked).flatMap(([k, v]) => (v ? [[k, v]] : []))) })}`;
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
    <StatCard
      href={noRevenuePage ? soldVouchersHref(dashboardPeriod) : boughtHref}
      icon={Banknote}
      label={label}
      value={`${sym()} ${total.toLocaleString()}`}
      testId="revenue-card"
      title="See the vouchers bought in this period, with the time of each sale"
    >
      <span className="inline-flex items-center gap-1 font-semibold text-blue-600">
        <Ticket size={11} />
        Vouchers: {sym()} {voucherRevenue.toLocaleString()}
      </span>
      {!portal && <span className="inline-flex items-center gap-1 font-semibold text-emerald-600">
        <PackageIcon size={11} />
        PPPoE: {sym()} {packageRevenue.toLocaleString()}
      </span>}
    </StatCard>
  );
}
