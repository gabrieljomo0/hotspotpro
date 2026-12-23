"use client";

import { RefreshButton } from "./RefreshButton";
// The admin dashboard's top bar: search, dark mode toggle, notifications,
// and the admin's own profile menu (which links to Account settings and
// logout). On a phone everything is a little smaller, so all of it fits.

import { NavArrows } from "@/components/dashboard/shared/NavArrows";
import { useState, useRef } from "react";
import Link from "next/link";
import {
  Bell,
  ChevronDown,
  LayoutDashboard,
  LogOut,
  Menu,
  Search,
  History,
  ShoppingBag,
  UserCircle2,
  Users2,
} from "lucide-react";

import { useDashboard } from "../context/DashboardContext";
import { shownNameOf, useMe } from "@/components/dashboard/shared/useMe";
import { DashboardScopeFilter } from "../overview/DashboardScopeFilter";
import { DropdownMenuPortal } from "../shared/DropdownMenuPortal";
import { signOutAndLeave } from "@/lib/signOut";

export function DashboardTopbar({
  onOpenMobile,
}: {
  onOpenMobile: () => void;
}) {
  const { currentAgent, getAdminAlerts, markAlertRead } = useDashboard();
  // A system user sees their own name and role, not the owner's.
  const me = useMe();
  const shownName = shownNameOf(me, currentAgent.name);
  const shownRole = me?.staff ? me.staff.roleName : currentAgent.role;
  const [profileOpen, setProfileOpen] = useState(false);
  const [alertsMenuOpen, setAlertsMenuOpen] = useState(false);
  const [alertsMenuRect, setAlertsMenuRect] = useState<DOMRect | null>(null);
  const alertsCloseTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  function openAlertsMenu(target: HTMLElement) {
    if (alertsCloseTimer.current) clearTimeout(alertsCloseTimer.current);
    setAlertsMenuRect(target.getBoundingClientRect());
    setAlertsMenuOpen(true);
  }

  function scheduleCloseAlertsMenu() {
    if (alertsCloseTimer.current) clearTimeout(alertsCloseTimer.current);
    alertsCloseTimer.current = setTimeout(() => setAlertsMenuOpen(false), 150);
  }

  function cancelCloseAlertsMenu() {
    if (alertsCloseTimer.current) clearTimeout(alertsCloseTimer.current);
  }
  const adminAlerts = getAdminAlerts();
  const unreadAdminAlerts = adminAlerts.filter((alert) => !alert.read);

  async function handleLogout() {
    // Full reload so nothing from this session stays in memory; Back then leads to the landing page.
    await signOutAndLeave();
  }

  const initials = shownName
    .split(" ")
    .map((part) => part[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  return (
    <header className="sticky top-0 z-30 flex h-20 items-center border-b border-line bg-surface px-2 transition-colors sm:px-4   md:px-6">
      <button
        type="button"
        onClick={onOpenMobile}
        className="rounded-xl p-2 text-ink-2 sm:mr-3 sm:p-2.5 transition hover:bg-soft   lg:hidden"
        aria-label="Open sidebar"
      >
        <Menu size={24} />
      </button>
      <NavArrows home="/dashboards" />

      <div className="relative hidden w-full max-w-md md:block">
        <Search
          size={19}
          className="absolute left-4 top-1/2 -translate-y-1/2 text-faint"
        />

        <input
          type="search"
          placeholder="Search users, routers or transactions..."
          className="h-12 w-full rounded-xl border border-line bg-surface pl-12 pr-20 text-sm text-ink outline-none transition focus:border-focus focus:bg-surface focus:ring-4 focus:ring-blue-100    "
        />

        <span className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md border border-line bg-surface px-2 py-1 text-xs text-muted   ">
          CTRL + K
        </span>
      </div>

      <div className="ml-auto flex items-center gap-0.5 sm:gap-3">
        <Link
          href="/shop"
          className="flex items-center gap-2 rounded-xl border-line bg-surface p-2 text-sm font-semibold text-ink-2 transition hover:bg-soft sm:border sm:px-4 sm:py-3"
          title="Shop"
          aria-label="Shop"
        >
          <ShoppingBag size={19} className="text-ink" />
          <span className="hidden sm:inline">Shop</span>
        </Link>

        {/* Filter the dashboard by site, router or agent */}
        <div className="hidden lg:block">
          <DashboardScopeFilter />
        </div>

        <RefreshButton size={22} className="rounded-xl sm:p-3" />

        <div
          className="relative"
          onMouseEnter={(event) => openAlertsMenu(event.currentTarget)}
          onMouseLeave={scheduleCloseAlertsMenu}
        >
          <button
            type="button"
            onClick={(event) => {
              setAlertsMenuRect((event.currentTarget as HTMLElement).getBoundingClientRect());
              setAlertsMenuOpen((current) => !current);
            }}
            className="relative rounded-xl p-2 text-ink-2 sm:p-3 transition hover:bg-soft  "
            aria-label="Notifications"
          >
            <Bell size={22} />

            {unreadAdminAlerts.length > 0 && (
              <span className="absolute right-1 top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1 text-xs font-bold text-white">
                {unreadAdminAlerts.length}
              </span>
            )}
          </button>

          {alertsMenuOpen && (
            <DropdownMenuPortal
              anchorRect={alertsMenuRect}
              onClose={() => setAlertsMenuOpen(false)}
              width={320}
              onMouseEnter={cancelCloseAlertsMenu}
              onMouseLeave={scheduleCloseAlertsMenu}
            >
              <div className="flex items-center justify-between border-b border-line-soft px-4 py-2.5">
                <span className="text-xs font-bold uppercase text-faint">Alerts</span>
                <Link href="/dashboards/settings/sms" onClick={() => setAlertsMenuOpen(false)} className="text-xs font-semibold text-ink hover:underline">
                  Configure
                </Link>
              </div>
              {adminAlerts.length === 0 ? (
                <p className="px-4 py-6 text-center text-xs text-faint">No alerts yet.</p>
              ) : (
                <div className="max-h-80 overflow-y-auto">
                  {adminAlerts.slice(0, 15).map((alert) => (
                    <button
                      key={alert.id}
                      type="button"
                      onClick={() => markAlertRead(alert.id)}
                      className={`block w-full border-b border-line-soft px-4 py-2.5 text-left text-xs last:border-0 ${
                        alert.read ? "text-faint" : "font-semibold text-ink"
                      } hover:bg-surface`}
                    >
                      <p>{alert.message}</p>
                      <p className="mt-0.5 text-[10px] text-faint">{alert.timestamp}</p>
                    </button>
                  ))}
                </div>
              )}
            </DropdownMenuPortal>
          )}
        </div>

        <div
          className="relative"
          onMouseEnter={() => setProfileOpen(true)}
          onMouseLeave={() => setProfileOpen(false)}
        >
          <button
            type="button"
            onClick={() => setProfileOpen((current) => !current)}
            aria-label="Your account"
            data-testid="profile-menu"
            className="flex items-center gap-3 rounded-xl p-1 transition hover:bg-surface sm:p-2"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-primary sm:h-11 sm:w-11 text-sm font-bold text-on-primary ring-2 ring-line">
              {initials || "AU"}
            </div>

            <div className="hidden text-left sm:block">
              <p className="text-sm font-semibold text-ink ">
                {shownName}
              </p>

              <p className="mt-0.5 text-xs text-muted ">
                {shownRole}
              </p>
            </div>

            <ChevronDown
              size={16}
              className="hidden text-muted sm:block"
            />
          </button>

          {profileOpen && (
            <>
              <button
                type="button"
                aria-label="Close profile menu"
                className="fixed inset-0 z-40 cursor-default"
                onClick={() => setProfileOpen(false)}
              />

              <div className="absolute right-0 top-16 z-50 w-56 overflow-hidden rounded-xl border border-line bg-surface py-2 text-left shadow-2xl">
                <div className="px-4 py-2.5">
                  <p className="text-sm font-bold text-ink">
                    {shownName}
                  </p>
                  <p className="text-xs text-muted">{currentAgent.email}</p>
                </div>

                <div className="my-1 border-t border-line-soft" />

                <Link
                  href="/dashboards/account"
                  onClick={() => setProfileOpen(false)}
                  className="flex items-center gap-2 px-4 py-2.5 text-sm text-ink-2 hover:bg-soft"
                >
                  <UserCircle2 size={16} />
                  Profile Settings
                </Link>
                <Link
                  href={`/agent-portal/${currentAgent.id}`}
                  onClick={() => setProfileOpen(false)}
                  className="flex items-center gap-2 px-4 py-2.5 text-sm text-ink-2 hover:bg-soft"
                >
                  <LayoutDashboard size={16} />
                  My Agent Dashboard
                </Link>
                <Link
                  href="/dashboards/agents"
                  onClick={() => setProfileOpen(false)}
                  className="flex items-center gap-2 px-4 py-2.5 text-sm text-ink-2 hover:bg-soft"
                  data-testid="menu-agent-profiles"
                >
                  <Users2 size={16} />
                  Agent Profiles
                </Link>
                {!me?.staff && (
                  <Link
                    href="/dashboards/settings/activity-logs"
                    onClick={() => setProfileOpen(false)}
                    className="flex items-center gap-2 px-4 py-2.5 text-sm text-ink-2 hover:bg-soft"
                    data-testid="menu-activity-log"
                  >
                    <History size={16} />
                    Activity Log
                  </Link>
                )}

                <div className="my-1 border-t border-line-soft" />

                <button
                  type="button"
                  onClick={handleLogout}
                  className="flex w-full items-center gap-2 px-4 py-2.5 text-sm font-semibold text-red-600 hover:bg-red-50"
                >
                  <LogOut size={16} />
                  Log Out
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
