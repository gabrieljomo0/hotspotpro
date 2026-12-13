"use client";

// The row on top of every Users page: one tile per list (Active, Inactive, Expired, Blocked, Loyalty), each with its
// live count. The tile you are on is highlighted.

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Activity, Ban, Clock, Gift, PauseCircle } from "lucide-react";

import { useDashboard } from "../context/DashboardContext";
import { isUsedUp } from "../vouchers/usedUp";
import { getUserId } from "./userLinks";

export function UsersNavTabs() {
  const pathname = usePathname();
  const { users, vouchers, getConnectionState, getLoyaltyPoints } = useDashboard();

  const states = users.map((u) => ({ u, s: getConnectionState(getUserId(u)) }));
  const active = states.filter(({ u, s }) => !s.paused && !s.blocked && u.status !== "Offline").length;
  const inactive = states.filter(({ u, s }) => s.paused || (!s.blocked && u.status === "Offline")).length;
  const blocked = states.filter(({ s }) => s.blocked).length;
  const expired = vouchers.filter((v) => isUsedUp(v)).length;

  const tabs = [
    { href: "/dashboards/users", label: "Active", count: active, icon: Activity, tone: "text-emerald-600 bg-emerald-50" },
    { href: "/dashboards/users/inactive", label: "Inactive", count: inactive, icon: PauseCircle, tone: "text-amber-600 bg-amber-50" },
    { href: "/dashboards/users/expired", label: "Expired", count: expired, icon: Clock, tone: "text-slate-600 bg-slate-100" },
    { href: "/dashboards/users/blocked", label: "Blocked", count: blocked, icon: Ban, tone: "text-red-600 bg-red-50" },
    {
      href: "/dashboards/users/loyalty-points",
      label: "Loyalty",
      count: users.filter((u) => getLoyaltyPoints(getUserId(u)) > 0).length,
      icon: Gift,
      tone: "text-violet-600 bg-violet-50",
    },
  ];

  return (
    <nav className="mb-5 grid grid-cols-2 gap-2 sm:grid-cols-5" aria-label="User lists" data-testid="users-nav">
      {tabs.map((tab) => {
        const Icon = tab.icon;
        const isActive = pathname === tab.href;
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={isActive ? "page" : undefined}
            data-testid={`users-nav-${tab.label.toLowerCase()}`}
            className={`flex items-center gap-3 rounded-2xl border bg-surface px-3 py-2.5 transition ${
              isActive ? "border-focus ring-1 ring-focus" : "border-line hover:border-line-strong"
            }`}
          >
            <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${tab.tone}`}>
              <Icon size={17} />
            </span>
            <span className="min-w-0">
              <span className="block truncate text-xs font-semibold text-muted">{tab.label}</span>
              <span className="block text-lg font-black leading-tight tabular-nums text-ink">{tab.count ?? "—"}</span>
            </span>
          </Link>
        );
      })}
    </nav>
  );
}
