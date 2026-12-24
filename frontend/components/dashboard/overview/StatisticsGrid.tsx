"use client";

import { localizeAmountString } from "@/components/dashboard/shared/currency";
import Link from "next/link";

import { statistics } from "../data/dashboard-data";
import { TotalVouchersStatCard } from "./TotalVouchersStatCard";
import { RoutersOnlineStatCard } from "./RoutersOnlineStatCard";
import { ActiveUsersStatCard } from "./ActiveUsersStatCard";
import { RevenueStatCard } from "./RevenueStatCard";
import { DataUsageStatCard } from "./DataUsageStatCard";

export function StatisticsGrid() {
  // Five cards: all in one row on wide screens, otherwise the last row is stretched so no gap is left.
  return (
    <section className="mt-5 grid gap-4 sm:grid-cols-2 sm:max-lg:[&>*:last-child]:col-span-2 lg:grid-cols-6 lg:max-2xl:[&>*]:col-span-2 lg:max-2xl:[&>*:nth-child(n+4)]:col-span-3 2xl:grid-cols-5">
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

        const Icon = statistic.icon;

        const cardClass =
          "min-h-[150px] rounded-2xl border border-line bg-surface p-5 shadow-[0_8px_24px_rgba(26,26,26,0.06)] transition-all duration-300 hover:-translate-y-1 hover:shadow-lg  ";

        const content = (
          <div className="flex items-center gap-4">
            <div
              className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-full ${statistic.iconClass}`}
            >
              <Icon size={27} />
            </div>

            <div className="min-w-0">
              <p className="text-sm font-medium text-muted ">
                {statistic.title}
              </p>

              <p className="mt-2 truncate text-2xl font-bold">
                {localizeAmountString(statistic.value)}
              </p>

              <p
                className={`mt-3 text-xs ${
                  statistic.isNeutral
                    ? "text-muted "
                    : statistic.href
                      ? "font-medium text-ink "
                      : "font-medium text-emerald-600 "
                }`}
              >
                {statistic.isNeutral || statistic.href
                  ? statistic.detail
                  : `↑ ${statistic.detail}`}
              </p>
            </div>
          </div>
        );

        return statistic.href ? (
          <Link
            key={statistic.title}
            href={statistic.href}
            className={cardClass}
          >
            {content}
          </Link>
        ) : (
          <article key={statistic.title} className={cardClass}>
            {content}
          </article>
        );
      })}
    </section>
  );
}
