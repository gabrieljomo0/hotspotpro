"use client";

// The agent's menu: the same look as the business dashboard's, with the pages this agent's permissions allow
// (navigation.ts). Collapses to icons on a computer, slides over the page on a phone.

import { Fragment } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, Wifi } from "lucide-react";

import { useAgentUnread } from "@/components/chat/useAgentUnread";
import { ThemePicker } from "@/components/dashboard/layout/ThemePicker";
import type { AgentProfile } from "@/components/dashboard/shared/types";
import { navigation } from "./navigation";

export function Sidebar({ agent, mobileOpen, collapsed, onCloseMobile, onToggleCollapse }: {
  agent: AgentProfile;
  mobileOpen: boolean;
  collapsed: boolean;
  onCloseMobile: () => void;
  onToggleCollapse: () => void;
}) {
  const pathname = usePathname();
  const unread = useAgentUnread(agent.id);
  const home = `/agent-portal/${agent.id}`;
  const groups = navigation
    .map((group) => ({ ...group, items: group.items.filter((item) => !item.permissionKey || agent.permissions[item.permissionKey] === "Allowed") }))
    .filter((group) => group.items.length > 0);

  return (
    <>
      {mobileOpen && <button type="button" onClick={onCloseMobile} className="fixed inset-0 z-40 bg-slate-950/60 lg:hidden" aria-label="Close sidebar overlay" />}

      <aside
        className={`fixed inset-y-0 left-0 z-50 h-screen overflow-y-auto overflow-x-hidden border-r border-line-strong bg-soft text-ink shadow-[6px_0_24px_rgba(26,26,26,0.05)] transition-all duration-300 lg:sticky lg:top-0 ${mobileOpen ? "translate-x-0" : "-translate-x-full"} ${collapsed ? "w-[82px]" : "w-[270px]"} lg:translate-x-0`}
      >
        <div className={`flex h-20 items-center border-b border-line-strong ${collapsed ? "justify-center px-3" : "justify-between px-5"}`}>
          {!collapsed && (
            <div className="flex min-w-0 items-center gap-3 overflow-hidden">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-surface text-ink"><Wifi size={26} strokeWidth={3} /></div>
              <div className="min-w-0 whitespace-nowrap">
                <p className="truncate text-xl font-bold leading-tight">HotspotPro</p>
                <p className="mt-1 text-xs text-muted">Billing System</p>
              </div>
            </div>
          )}
          <button
            type="button"
            // On a phone it closes the menu; on a computer it makes it small.
            onClick={() => (window.innerWidth < 1024 ? onCloseMobile() : onToggleCollapse())}
            className={`flex shrink-0 items-center justify-center bg-transparent p-0 text-ink-2 transition hover:text-ink focus:outline-none ${collapsed ? "h-11 w-11" : "h-10 w-10"}`}
            aria-label={collapsed ? "Show sidebar" : "Hide sidebar"}
            title={collapsed ? "Show sidebar" : "Hide sidebar"}
          >
            <Menu size={collapsed ? 28 : 25} strokeWidth={2.4} />
          </button>
        </div>

        <div className="px-3 py-5">
          <nav aria-label="Menu">
            {groups.map((group, i) => (
              <Fragment key={group.heading}>
                {i > 0 && <div role="separator" className={`mb-5 mt-4 border-t border-line-strong ${collapsed ? "mx-1" : "mx-2"}`} />}
                <section className="mb-2">
                  {!collapsed && <p className="mb-2 px-3 text-xs font-semibold uppercase tracking-[0.16em] text-faint">{group.heading}</p>}
                  <div className="space-y-1.5">
                    {group.items.map((item) => {
                      const Icon = item.icon;
                      const href = item.href === "/agent-portal/" ? home : item.href.replace("{id}", agent.id);
                      const active = href === home ? pathname === home : pathname === href || pathname.startsWith(`${href}/`);
                      const waiting = item.label === "Messages" ? unread.count : 0;
                      return (
                        <Link
                          key={item.label}
                          href={href}
                          onClick={onCloseMobile}
                          aria-current={active ? "page" : undefined}
                          title={collapsed ? item.label : undefined}
                          className={`flex w-full items-center rounded-xl text-left text-sm transition-all duration-200 ${collapsed ? "justify-center px-2 py-3" : "gap-3 px-3 py-3"} ${active ? "bg-surface font-bold text-ink shadow-sm ring-1 ring-line-strong" : "text-ink-2 hover:bg-line hover:text-ink"}`}
                        >
                          <Icon size={19} className="shrink-0" />
                          {!collapsed && <span className="truncate">{item.label}</span>}
                          {!collapsed && waiting > 0 && <span className="ml-auto rounded-full bg-red-500 px-2 py-0.5 text-[10px] font-bold text-white" data-testid="nav-messages-unread">{waiting}</span>}
                        </Link>
                      );
                    })}
                  </div>
                </section>
              </Fragment>
            ))}
          </nav>

          <section className="mt-4 border-t border-line-strong pt-5">
            <div className={`rounded-xl border border-line-strong bg-surface ${collapsed ? "p-2" : "p-4"}`}>
              {!collapsed && <p className="mb-2 px-2 text-sm font-semibold">Theme</p>}
              <ThemePicker compact={collapsed} vertical={collapsed} />
            </div>
          </section>

          {!collapsed && (
            <div className="px-2 py-5 text-xs text-faint">
              <p>© {new Date().getFullYear()} HotspotPro</p>
              <p className="mt-1">Version 1.0.0</p>
            </div>
          )}
        </div>
      </aside>
    </>
  );
}
