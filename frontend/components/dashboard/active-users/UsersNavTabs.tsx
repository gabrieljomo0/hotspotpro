"use client";

// The row on top of every Users page: one tile per list (Active, In use, Inactive, Expired, Blocked, Loyalty) and Traffic analytics, each with its
// live count. The tile you are on is highlighted.

import { useLoyaltyStanding } from "../shared/loyalty";
import Link from "@/components/shared/AppLink";
import { usePathname } from "next/navigation";
import { Activity, Ban, BarChart3, Clock, Gift, PauseCircle, Wifi } from "lucide-react";

import { useAppHref, usePortal } from "@/components/shared/portalView";
import { useDashboard } from "../context/DashboardContext";
import { isUsedUp } from "../vouchers/usedUp";
import { isInUse } from "@/components/dashboard/vouchers/VoucherTiles";
import { getUserId } from "./userLinks";

export function UsersNavTabs() {
  const pathname = usePathname();
  const portal = usePortal();
  const hrefOf = useAppHref();
  // An agent whose owner turned the lists off sees only who is online.
  const seesLists = !portal || portal.agent.isDefault || portal.agent.permissions["users.viewLists"] !== "Denied";
  const { users, vouchers, getConnectionState } = useDashboard();
  const standing = useLoyaltyStanding();

  const states = users.map((u) => ({ s: getConnectionState(getUserId(u)) }));
  const active = states.filter(({ s }) => !s.paused && !s.blocked && !s.away).length;
  // Why the owner sees 0 here while somebody is online: that voucher was made on the business side.
  const onBusiness = (portal?.businessUsers ?? []).filter((u) => { const s = getConnectionState(getUserId(u)); return !s.paused && !s.blocked && !s.away; }).length;
  const inactive = states.filter(({ s }) => s.paused || (!s.blocked && s.away)).length;
  const blocked = states.filter(({ s }) => s.blocked).length;
  const expired = vouchers.filter((v) => isUsedUp(v)).length;
  const inUse = vouchers.filter(isInUse).length;

  const tabs = [
    { href: "/dashboards/users", label: "Active", count: active, icon: Activity, tone: "text-emerald-600 bg-emerald-50" },
    { href: "/dashboards/users/in-use", label: "In use", count: inUse, icon: Wifi, tone: "text-sky-600 bg-sky-50" },
    { href: "/dashboards/users/inactive", label: "Inactive", count: inactive, icon: PauseCircle, tone: "text-amber-600 bg-amber-50" },
    { href: "/dashboards/users/expired", label: "Expired", count: expired, icon: Clock, tone: "text-slate-600 bg-slate-100" },
    { href: "/dashboards/users/blocked", label: "Blocked", count: blocked, icon: Ban, tone: "text-red-600 bg-red-50" },
    {
      href: "/dashboards/users/loyalty-points",
      label: "Loyalty",
      count: users.filter((u) => standing(getUserId(u)).have > 0).length,
      icon: Gift,
      tone: "text-violet-600 bg-violet-50",
    },
    { href: "/dashboards/users/traffic", label: "Traffic", count: undefined as number | undefined, icon: BarChart3, tone: "text-sky-600 bg-sky-50", note: "Sites & data" },
  ];

  if (!seesLists) return null;
  return (
    <>
    <nav className="mb-5 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7" aria-label="User lists" data-testid="users-nav">
      {tabs.map((tab) => {
        const Icon = tab.icon;
        const isActive = pathname === hrefOf(tab.href);
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={isActive ? "page" : undefined}
            data-testid={`users-nav-${tab.label.toLowerCase().replace(/ /g, "-")}`}
            className={`flex items-center gap-3 rounded-2xl border bg-surface px-3 py-2.5 transition ${
              isActive ? "border-focus ring-1 ring-focus" : "border-line hover:border-line-strong"
            }`}
          >
            <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${tab.tone}`}>
              <Icon size={17} />
            </span>
            <span className="min-w-0">
              <span className="block truncate text-xs font-semibold text-muted">{tab.label}</span>
              <span className="block text-lg font-black leading-tight tabular-nums text-ink">
                {"note" in tab && tab.note ? <span className="text-sm font-bold">{tab.note}</span> : tab.count ?? "—"}
              </span>
            </span>
          </Link>
        );
      })}
    </nav>
    {onBusiness > 0 && (
      <p className="-mt-2 mb-5 text-sm text-muted" data-testid="business-online">
        {onBusiness} more {onBusiness === 1 ? "person is" : "people are"} online with vouchers made on the business side. They show on the business dashboard.
      </p>
    )}
    </>
  );
}
