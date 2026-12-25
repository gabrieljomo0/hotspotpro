"use client";

import { localizeAmountString } from "@/components/dashboard/shared/currency";

import { statistics } from "../data/dashboard-data";
import { TotalVouchersStatCard } from "./TotalVouchersStatCard";
import { RoutersOnlineStatCard } from "./RoutersOnlineStatCard";
import { ActiveUsersStatCard } from "./ActiveUsersStatCard";
import { RevenueStatCard } from "./RevenueStatCard";
import { DataUsageStatCard } from "./DataUsageStatCard";
import { StatCard } from "./StatCard";

export function StatisticsGrid() {
  // Five small cards: one row on a computer, 3 + 2 on a small laptop; on smaller screens revenue has the first row and the others go two by two.
  return (
    <section className="mt-4 grid grid-cols-2 gap-3 max-lg:[&>*:first-child]:col-span-2 lg:max-xl:grid-cols-6 lg:max-xl:[&>*]:col-span-2 lg:max-xl:[&>*:nth-child(n+4)]:col-span-3 xl:grid-cols-5">
      {statistics.map((statistic) => {
        if (statistic.title === "Today's Revenue") {
          return <RevenueStatCard key={statistic.title} />;
        }

        if (statistic.title === "Active Users") {
          return <ActiveUsersStatCard key={statistic.title} />;
        }

        if (statistic.title === "Total Vouchers") {
          return <TotalVouchersStatCard key={statistic.title} />;
        }

        if (statistic.title === "Data Usage") {
          return <DataUsageStatCard key={statistic.title} />;
        }

        if (statistic.title === "Routers Online") {
          return <RoutersOnlineStatCard key={statistic.title} />;
        }

        return (
          <StatCard key={statistic.title} href={statistic.href} icon={statistic.icon} label={statistic.title} value={localizeAmountString(statistic.value)}>
            <span className={statistic.isNeutral ? "text-muted" : "font-medium text-ink"}>{statistic.detail}</span>
          </StatCard>
        );
      })}
    </section>
  );
}
