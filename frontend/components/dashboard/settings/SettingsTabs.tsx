"use client";

// Settings layout: a horizontal bar of four groups across the top, the pages of the chosen group as a
// row of buttons under it, then the page itself.

import Link from "next/link";
import type { ReactNode } from "react";
import {
  Bell,
  BellRing,
  CreditCard,
  FileText,
  Globe,
  History,
  Link2,
  MessageCircle,
  MessageSquare,
  Receipt,
  Settings,
  Shield,
  ShieldCheck,
  Star,
  Trash2,
  UserCog,
  Wifi,
  Wrench,
  type LucideIcon,
} from "lucide-react";

import { isClientView, useMe } from "@/components/dashboard/shared/useMe";
import { BackLink } from "@/components/dashboard/shared/BackLink";

type Item = { key: string; label: string; hint: string; icon: LucideIcon; href?: string };
type Group = { title: string; items: Item[] };

const GROUPS: Group[] = [
  {
    title: "Business",
    items: [
      { key: "general", label: "General", hint: "Name, logo, region and currency, agent commission.", icon: Settings },
      { key: "payments", label: "Payments", hint: "Mobile money (Hubtel) so customers can pay on the login page.", icon: CreditCard },
      { key: "hotspot", label: "Hotspot rules", hint: "Rules shared by all routers: voucher codes, devices, tethering, PPPoE sign-up.", icon: Wifi },
      { key: "captive-portal", label: "Captive portal", hint: "Where each router's login page is designed.", icon: Globe },
      { key: "sites", label: "Sites", hint: "Your locations and the routers in each.", icon: Link2 },
      { key: "loyalty", label: "Loyalty", hint: "Rewards for customers who keep buying.", icon: Star },
    ],
  },
  {
    title: "Plan & billing",
    items: [
      { key: "subscription", label: "Subscription", hint: "Your HotspotPro plan and renewals.", icon: Receipt },
      { key: "payment-history", label: "Payment history", hint: "What you have paid HotspotPro.", icon: History },
    ],
  },
  {
    title: "Messages",
    items: [
      { key: "sms", label: "SMS", hint: "Text messages to customers.", icon: MessageSquare },
      { key: "whatsapp", label: "WhatsApp", hint: "WhatsApp messages and community groups.", icon: MessageCircle },
      { key: "notifications", label: "Notifications", hint: "What you are told about, and how.", icon: Bell },
      { key: "alerts", label: "Alerts", hint: "Warnings when routers or sales need attention.", icon: BellRing },
    ],
  },
  {
    title: "Team & safety",
    items: [
      { key: "security", label: "Security", hint: "Sign-in protection for your account.", icon: Shield },
      { key: "users", label: "System users", hint: "", icon: UserCog, href: "/dashboards/settings/users" },
      { key: "roles", label: "Roles & permissions", hint: "", icon: ShieldCheck, href: "/dashboards/settings/roles" },
      { key: "activity-logs", label: "Activity logs", hint: "", icon: FileText, href: "/dashboards/settings/activity-logs" },
      { key: "voucher-cleanup", label: "Voucher clean-up", hint: "Remove old used or expired vouchers automatically.", icon: Trash2 },
    ],
  },
];

// On narrow screens, scroll the chosen tab into view inside its row (rows only, never the page).
function showInBar(el: HTMLAnchorElement | null) {
  const row = el?.parentElement;
  if (el && row && row.scrollWidth > row.clientWidth) row.scrollLeft = el.offsetLeft - row.offsetLeft - 16;
}

const hrefOf = (item: Item) => item.href ?? (item.key === "general" ? "/dashboards/settings" : `/dashboards/settings/${item.key}`);

/** The settings menu and the chosen section. `showTitle` off when the page draws its own heading. */
export function SettingsTabs({ activeTab, children, showTitle = true }: { activeTab: string; children?: ReactNode; showTitle?: boolean }) {
  const me = useMe();
  // Configuration stays with the person who set the business up.
  const LOCKED = new Set(["domain", "sites", "hotspot", "captive-portal"]);
  const client = isClientView(me) || !!me?.managed;
  const groups = GROUPS.map((g) => ({
    ...g,
    items: [
      ...g.items.filter((i) => !(client && LOCKED.has(i.key))),
      // "Support access" is only for a business someone set up for this owner.
      ...(g.title === "Team & safety" && me?.managed
        ? [{ key: "support-access", label: "Support access", hint: "Let your installer help with your business.", icon: Wrench }]
        : []),
    ],
  })).filter((g) => g.items.length);
  const current = groups.flatMap((g) => g.items).find((i) => i.key === activeTab);

  // The group the current page belongs to (falls back to the first one).
  const activeGroup = groups.find((g) => g.items.some((i) => i.key === activeTab)) ?? groups[0];

  return (
    <div className="w-full">
      <BackLink />
      <h2 className="mb-4 text-3xl font-bold tracking-tight md:text-4xl">Settings</h2>

      {/* Top bar: the four groups. Clicking a group opens its first page. */}
      <nav aria-label="Settings groups" className="border-b border-line" data-testid="settings-groups">
        <div className="-mb-px flex gap-1 overflow-x-auto [scrollbar-width:none]">
          {groups.map((g) => {
            const active = g.title === activeGroup.title;
            return (
              <Link
                key={g.title}
                href={hrefOf(g.items[0])}
                aria-current={active ? "true" : undefined}
                ref={active ? showInBar : undefined}
                data-testid={`settings-group-${g.title}`}
                className={`shrink-0 border-b-2 px-4 py-2.5 text-sm font-bold transition ${
                  active ? "border-primary text-ink" : "border-transparent text-muted hover:text-ink"
                }`}
              >
                {g.title}
              </Link>
            );
          })}
        </div>
      </nav>

      {/* Second row: the pages in that group. */}
      <nav aria-label="Settings" className="mt-3 mb-6 flex gap-2 overflow-x-auto [scrollbar-width:none]" data-testid="settings-menu">
        {activeGroup.items.map((item) => {
          const Icon = item.icon;
          const active = item.key === activeTab;
          return (
            <Link
              key={item.key}
              href={hrefOf(item)}
              aria-current={active ? "page" : undefined}
              ref={active ? showInBar : undefined}
              data-testid={`settings-nav-${item.key}`}
              className={`flex shrink-0 items-center gap-2 rounded-full px-3.5 py-1.5 text-sm font-semibold transition ${
                active ? "bg-primary text-on-primary" : "bg-soft text-ink-2 hover:bg-line-soft"
              }`}
            >
              <Icon size={15} />
              {item.label}
            </Link>
          );
        })}
      </nav>

      {showTitle && current?.hint && <p className="mb-5 text-sm text-muted" data-testid="settings-section-title">{current.hint}</p>}
      {children}
    </div>
  );
}
