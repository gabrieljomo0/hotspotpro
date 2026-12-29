"use client";

// The admin dashboard's left sidebar. Renders the navigation groups from
// navigationGroups in dashboard-data.ts, highlights whichever link matches
// the current page, and can collapse to icon-only. This is the admin
// equivalent of components/agent-portal/Sidebar.tsx (that one is for the
// separate agent/reseller portal, not this admin dashboard).

import Link from "next/link";
import { Fragment, useState } from "react";

import {
  ChevronDown,
  Banknote,
  Menu,
  Router,
  Settings,
  ShoppingCart,
  UserPlus,
  Wifi,
} from "lucide-react";

import { navigationGroups, clientNetworkGroup } from "../data/dashboard-data";
import { canUse, featureOfHref, featureOfSection, isTesting, useOwnerPreview } from "../shared/features";
import { useDashboard } from "../context/DashboardContext";
import { ThemePicker } from "./ThemePicker";
import { isClientView, keptBack, noConfiguration, staffMenu, useMe } from "../shared/useMe";

export function DashboardSidebar({
  mobileOpen,
  collapsed,
  onCloseMobile,
  onToggleCollapse,
}: {
  mobileOpen: boolean;
  collapsed: boolean;
  onCloseMobile: () => void;
  onToggleCollapse: () => void;
}) {
  // Agent applications waiting for a decision — shown as a badge on Agents.
  const { approvalRequests } = useDashboard();
  const waitingApplications = approvalRequests.filter(
    (request) =>
      request.type === "New Agent" && (request.status === "Pending" || request.status === "Under Review"),
  ).length;

  const me = useMe();
  const ownerPreview = useOwnerPreview();

  const [openMenus, setOpenMenus] = useState<Record<string, boolean>>({
    Revenue: false,
    Marketing: false,
    Configuration: false,
    "Client Sites": false,
    "My Network": false,
    Settings: false,
  });

  function toggleMenu(menu: string) {
    setOpenMenus((current) => ({
      ...current,
      [menu]: !current[menu],
    }));
  }

  return (
    <>
      {mobileOpen && (
        <button
          type="button"
          aria-label="Close navigation overlay"
          onClick={onCloseMobile}
          className="fixed inset-0 z-40 bg-slate-950/60 lg:hidden"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-50 h-screen overflow-y-auto overflow-x-hidden border-r border-line-strong bg-soft text-ink shadow-[6px_0_24px_rgba(26,26,26,0.05)] transition-all duration-300 lg:sticky lg:top-0 ${
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        } ${collapsed ? "w-[82px]" : "w-[270px]"} lg:translate-x-0`}
      >
        <div className="relative min-h-full">
          <div
            className={`flex h-20 items-center border-b border-line-strong ${
              collapsed ? "justify-center px-3" : "justify-between px-5"
            }`}
          >
            {!collapsed && (
              <div className="flex min-w-0 items-center gap-3 overflow-hidden">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-surface text-ink">
                  <Wifi size={26} strokeWidth={3} />
                </div>

                <div className="min-w-0 whitespace-nowrap">
                  <h1 className="truncate text-xl font-bold leading-tight">
                    HotspotPro
                  </h1>
                  <p className="mt-1 text-xs text-muted">
                    Billing System
                  </p>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                if (window.innerWidth < 1024) {
                  onCloseMobile();
                } else {
                  onToggleCollapse();
                }
              }}
              className={`flex shrink-0 items-center justify-center bg-transparent p-0 text-ink-2 transition hover:text-ink focus:outline-none ${
                collapsed ? "h-11 w-11" : "h-10 w-10"
              }`}
              aria-label={collapsed ? "Show sidebar" : "Hide sidebar"}
              title={collapsed ? "Show sidebar" : "Hide sidebar"}
            >
              <Menu size={collapsed ? 28 : 25} strokeWidth={2.4} />
            </button>
          </div>

          <div className="px-3 py-5">
            {navigationGroups
              // New features not released yet (Platform Admin → New features): seen only in the super admin's own
              // business and in testing accounts, tagged "Testing". Once released, every business sees them like any other menu item.
              .filter((group) => {
                const f = featureOfSection(group.title);
                return !f || canUse(me, f.key);
              })
              .map((group) => {
                const sectionTesting = (() => {
                  const f = featureOfSection(group.title);
                  return !!f && isTesting(me, f.key);
                })();
                return {
                  ...group,
                  items: group.items
                    .filter((item) => {
                      const f = featureOfHref(item.href);
                      return !f || canUse(me, f.key);
                    })
                    .map((item) => {
                      const f = featureOfHref(item.href);
                      return sectionTesting || (f && isTesting(me, f.key)) ? { ...item, testing: true } : item;
                    }),
                };
              })
              // Client Sites: approved installers only. A business someone set up for this owner: none, and "My Network" instead of Configuration.
              .filter((group) => !((isClientView(me) || !me?.installs) && group.title === "Client Sites"))
              .map((group) => (noConfiguration(me) && group.title === "Configuration" ? clientNetworkGroup : group))
              .map((group) => (me?.clientOff?.length ? { ...group, items: group.items.filter((item) => !keptBack(me, item.href)) } : group))
              // A system user: only the sections their role uses.
              .filter((group) => !staffMenu(me).hide.has(group.title))
              .map((group) =>
                staffMenu(me).network && group.title === "Configuration"
                  ? { ...clientNetworkGroup, items: clientNetworkGroup.items.filter((item) => !item.href?.includes("momo")) } // payment settings stay with the owner
                  : group,
              )
              .map((group) => {
                const only = staffMenu(me).settingsItems;
                return only && group.title === "Settings" ? { ...group, items: group.items.filter((item) => only.has(item.href ?? "")) } : group;
              })
              // Referral earnings belong to the business owner only.
              .map((group) => (me?.staff || isClientView(me) ? { ...group, items: group.items.filter((item) => item.href !== "/dashboards/referrals") } : group))
              .map((group) => (me?.greets ? group : { ...group, items: group.items.filter((item) => item.href !== "/dashboards/greetings") }))
              .filter((group) => group.items.length > 0)
              .map((group) => {
              const isMain = group.title === "Main";
              const isOpen = openMenus[group.title] ?? false;

              const groupIcon =
                group.title === "Revenue"
                    ? Banknote
                    : group.title === "Marketing"
                      ? ShoppingCart
                      : group.title === "Configuration" || group.title === "My Network"
                        ? Router
                        : group.title === "Client Sites"
                          ? UserPlus
                          : Settings;

              const GroupIcon = groupIcon;

              if (isMain) {
                return (
                  <section key={group.title} className="mb-2">
                    {!collapsed && (
                      <p className="mb-2 px-3 text-xs font-semibold uppercase tracking-[0.16em] text-faint">
                        Main
                      </p>
                    )}

                    {collapsed && (
                      <div className="mb-3 border-t border-line-strong" />
                    )}

                    <div className="space-y-1.5">
                      {group.items.map((item) => {
                        const Icon = item.icon;

                        const itemClass = `flex w-full items-center rounded-xl text-left text-sm transition-all duration-200 ${
                          collapsed
                            ? "justify-center px-2 py-3"
                            : "gap-3 px-3 py-3"
                        } ${
                          item.active
                            ? "bg-surface font-bold text-ink shadow-sm ring-1 ring-line-strong"
                            : "text-ink-2 hover:bg-line hover:text-ink"
                        }`;

                        const showBadge = item.href === "/dashboards/agents" && waitingApplications > 0;

                        const content = (
                          <>
                            <span className="relative shrink-0">
                              <Icon size={19} />
                              {showBadge && collapsed && (
                                <span
                                  data-testid="sidebar-agents-dot"
                                  className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-amber-500"
                                />
                              )}
                            </span>
                            {!collapsed && (
                              <span className="truncate">{item.label}</span>
                            )}
                            {!collapsed && showBadge && (
                              <span
                                data-testid="sidebar-agents-badge"
                                title={`${waitingApplications} agent application${waitingApplications === 1 ? "" : "s"} waiting`}
                                className="ml-auto rounded-full bg-amber-500 px-2 py-0.5 text-[10px] font-bold text-white"
                              >
                                {waitingApplications}
                              </span>
                            )}
                          </>
                        );

                        const control = item.href ? (
                          <Link
                            href={item.href}
                            title={collapsed ? item.label : undefined}
                            className={itemClass}
                          >
                            {content}
                          </Link>
                        ) : (
                          <button
                            type="button"
                            title={collapsed ? item.label : undefined}
                            className={itemClass}
                          >
                            {content}
                          </button>
                        );

                        return (
                          <Fragment key={item.label}>
                            {control}
                            {item.dividerAfter && (
                              <div
                                role="separator"
                                className={`mt-4 border-t border-line-strong ${collapsed ? "mx-1" : "mx-2"}`}
                              />
                            )}
                          </Fragment>
                        );
                      })}
                    </div>
                  </section>
                );
              }

              return (
                <Fragment key={group.title}>
                <section className="mb-2">
                  <button
                    type="button"
                    onClick={() => toggleMenu(group.title)}
                    title={collapsed ? group.title : undefined}
                    aria-expanded={isOpen}
                    className={`flex w-full items-center rounded-xl text-left text-sm font-semibold text-ink-2 transition hover:bg-line hover:text-ink ${
                      collapsed
                        ? "justify-center px-2 py-3"
                        : "gap-3 px-3 py-3"
                    }`}
                  >
                    <GroupIcon size={19} className="shrink-0" />

                    {!collapsed && (
                      <>
                        <span className="flex-1">{group.title}</span>
                        <ChevronDown
                          size={17}
                          className={`transition-transform duration-200 ${
                            isOpen ? "rotate-180" : ""
                          }`}
                        />
                      </>
                    )}
                  </button>

                  {isOpen && (
                    <div
                      className={`space-y-1 ${
                        collapsed
                          ? "mt-1"
                          : "ml-5 border-l border-line-strong pl-3"
                      }`}
                    >
                      {group.items.map((item) => {
                        const Icon = item.icon;

                        const submenuClass = `flex w-full items-center rounded-lg text-left text-sm text-muted transition hover:bg-surface hover:text-ink ${
                          collapsed
                            ? "justify-center px-2 py-2.5"
                            : "gap-3 px-3 py-2.5"
                        }`;

                        const content = (
                          <>
                            <Icon size={17} className="shrink-0" />
                            {!collapsed && (
                              <span className="truncate">{item.label}</span>
                            )}
                            {!collapsed && item.testing && !ownerPreview && (
                              <span className="ml-auto shrink-0 rounded bg-amber-100 px-1.5 py-0.5 text-[9px] font-bold uppercase text-amber-800" title="Only you see this until you release it in Platform Admin → New features" data-testid="sidebar-testing">
                                Testing
                              </span>
                            )}
                          </>
                        );

                        return item.href ? (
                          <Link
                            key={item.label}
                            href={item.href}
                            title={collapsed ? item.label : undefined}
                            className={submenuClass}
                          >
                            {content}
                          </Link>
                        ) : (
                          <button
                            type="button"
                            key={item.label}
                            title={collapsed ? item.label : undefined}
                            className={submenuClass}
                          >
                            {content}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </section>
                {group.dividerAfter && (
                  <div
                    role="separator"
                    className={`mb-5 mt-4 border-t border-line-strong ${collapsed ? "mx-1" : "mx-2"}`}
                  />
                )}
                </Fragment>
              );
            })}

            <section className="mt-4 border-t border-line-strong pt-5">
              <div
                className={`rounded-xl border border-line-strong bg-surface ${
                  collapsed ? "p-2" : "p-4"
                }`}
              >
                {!collapsed && <p className="mb-2 px-2 text-sm font-semibold">Theme</p>}
                <ThemePicker compact={collapsed} vertical={collapsed} />
              </div>
            </section>

            {!collapsed && (
              <div className="px-2 py-5 text-xs text-faint">
                <p>© 2026 HotspotPro</p>
                <p className="mt-1">Version 1.0.0</p>
              </div>
            )}
          </div>
        </div>
      </aside>
    </>
  );
}
