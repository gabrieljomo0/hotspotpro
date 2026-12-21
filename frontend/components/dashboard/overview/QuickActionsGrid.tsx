"use client";

import Link from "next/link";

import { quickActions } from "../data/dashboard-data";
import { isClientView, staffMenu, useMe } from "../shared/useMe";

export function QuickActionsGrid() {
  // The owner of a business that was set up for them does not add routers (the person who set it up does).
  const me = useMe();
  // A system user without router work (no Configuration menu) does not get "Add Router" either.
  const noRouters = isClientView(me) || staffMenu(me).hide.has("Configuration");
  const perms = me?.staff?.perms;
  const noAgents = !!me?.staff && me.staff.role !== "administrator" && perms?.agents !== true;
  // The sales report is money: a system user without money access does not get "Report".
  const noMoney = staffMenu(me).hide.has("Revenue");
  const actions = quickActions.filter(
    (a) =>
      !(noRouters && a.href?.startsWith("/dashboards/configuration")) &&
      !(noAgents && a.href?.startsWith("/dashboards/agents")) &&
      !(noMoney && a.href?.startsWith("/dashboards/revenue")),
  );
  return (
    <section className="grid gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5">
      {actions.map((action) => {
        const Icon = action.icon;

        const className =
          "group flex min-h-[96px] items-center gap-4 rounded-2xl border border-line bg-surface p-4 text-left shadow-[0_8px_24px_rgba(26,26,26,0.06)] transition-all duration-300 hover:-translate-y-1 hover:border-focus hover:shadow-lg   dark:hover:border-focus";

        const content = (
          <>
            <div
              className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl transition-transform duration-300 group-hover:scale-105 ${action.iconClass}`}
            >
              <Icon size={23} />
            </div>

            <div className="min-w-0">
              <p className="truncate text-sm font-bold">{action.title}</p>

              <p className="mt-1 truncate text-xs text-muted ">
                {action.subtitle}
              </p>
            </div>
          </>
        );

        return action.href ? (
          <Link key={action.title} href={action.href} className={className}>
            {content}
          </Link>
        ) : (
          <button type="button" key={action.title} className={className}>
            {content}
          </button>
        );
      })}
    </section>
  );
}
