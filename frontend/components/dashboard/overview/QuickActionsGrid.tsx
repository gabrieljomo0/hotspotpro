"use client";

import Link from "@/components/shared/AppLink";

import { quickActions } from "../data/dashboard-data";
import { portalHref, usePortal } from "@/components/shared/portalView";
import { keptBack, noConfiguration, staffMenu, useMe } from "../shared/useMe";

const AGENT_NEEDS: Record<string, string[]> = { "Generate Voucher": ["voucher.generate", "voucher.sell"], Packages: ["packages.view"], Report: ["reports.view"] };

export function QuickActionsGrid() {
  // The owner of a business that was set up for them does not add routers (the person who set it up does).
  const me = useMe();
  const portal = usePortal();
  // A system user without router work (no Configuration menu) does not get "Add Router" either.
  const noRouters = noConfiguration(me) || staffMenu(me).hide.has("Configuration");
  const perms = me?.staff?.perms;
  const noAgents = !!me?.staff && me.staff.role !== "administrator" && perms?.agents !== true;
  // The sales report is money: a system user without money access does not get "Report".
  const noMoney = staffMenu(me).hide.has("Revenue");
  const actions = quickActions.filter(
    (a) =>
      // An agent: only what their permissions allow; routers and agents are the owner's.
      (!portal || (!!portalHref(a.href ?? "", portal) && portal.can(...AGENT_NEEDS[a.title] ?? []))) &&
      !keptBack(me, a.href) &&
      !(noRouters && a.href?.startsWith("/dashboards/configuration")) &&
      !(noAgents && a.href?.startsWith("/dashboards/agents")) &&
      !(noMoney && a.href?.startsWith("/dashboards/revenue")),
  );
  // As many in a row as fit; the last row stretches, whatever the number of shortcuts.
  return (
    <section className="flex flex-wrap gap-3">
      {actions.map((action) => {
        const Icon = action.icon;
        const className =
          "group flex min-h-11 min-w-0 flex-1 basis-[calc(50%-0.375rem)] items-center gap-2 rounded-xl border border-line bg-surface px-2.5 py-2 text-left shadow-[0_4px_14px_rgba(26,26,26,0.05)] transition-all duration-300 hover:-translate-y-0.5 hover:border-focus hover:shadow-md sm:basis-[175px]";
        const content = (
          <>
            <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${action.iconClass}`}><Icon size={15} /></span>
            <span className="min-w-0 text-[13px] font-bold leading-tight">{action.title}</span>
          </>
        );

        return action.href ? (
          <Link key={action.title} href={action.href} title={action.subtitle} data-testid="quick-action" className={className}>
            {content}
          </Link>
        ) : (
          <button type="button" key={action.title} title={action.subtitle} data-testid="quick-action" className={className}>
            {content}
          </button>
        );
      })}
    </section>
  );
}
