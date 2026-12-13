"use client";

// Settings layout: a short side menu in plain groups on the left, the chosen section on the right.
// On phones the menu becomes one scrollable row of buttons above the section.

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
      { key: "users", label: "System users", hint: "", icon: UserCog, href: "/dashboards/settings/users" },
      { key: "roles", label: "Roles & permissions", hint: "", icon: ShieldCheck, href: "/dashboards/settings/roles" },
      { key: "security", label: "Security", hint: "Sign-in protection for your account.", icon: Shield },
      { key: "activity-logs", label: "Activity logs", hint: "", icon: FileText, href: "/dashboards/settings/activity-logs" },
      { key: "voucher-cleanup", label: "Voucher clean-up", hint: "Remove old used or expired vouchers automatically.", icon: Trash2 },
    ],
  },
];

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

  const link = (item: Item, compact = false) => {
    const Icon = item.icon;
    const active = item.key === activeTab;
    return (
      <Link
        key={item.key}
        href={hrefOf(item)}
        aria-current={active ? "page" : undefined}
        data-testid={`settings-nav-${item.key}`}
        className={`flex items-center gap-2.5 rounded-lg text-sm font-semibold transition ${
          compact ? "shrink-0 border px-3 py-2" : "px-3 py-2"
        } ${active ? "bg-surface text-ink shadow-sm ring-1 ring-line" : compact ? "border-line text-muted" : "text-muted hover:bg-surface hover:text-ink"}`}
      >
        <Icon size={16} className="shrink-0" />
        {item.label}
      </Link>
    );
  };

  return (
    <div className="w-full">
      <BackLink />
      <h2 className="mb-5 text-3xl font-bold tracking-tight md:text-4xl">Settings</h2>

      {/* Phones: one scrollable row */}
      <nav aria-label="Settings" className="-mx-1 mb-5 flex gap-2 overflow-x-auto px-1 pb-1 lg:hidden">
        {groups.flatMap((g) => g.items).map((i) => link(i, true))}
      </nav>

      <div className="flex gap-6">
        <nav aria-label="Settings" className="hidden w-56 shrink-0 lg:block" data-testid="settings-menu">
          <div className="sticky top-4 space-y-5">
            {groups.map((g) => (
              <div key={g.title}>
                <p className="mb-1.5 px-3 text-[11px] font-bold uppercase tracking-wider text-faint">{g.title}</p>
                <div className="space-y-0.5">{g.items.map((i) => link(i))}</div>
              </div>
            ))}
          </div>
        </nav>

        <div className="min-w-0 flex-1">
          {showTitle && current && (
            <div className="mb-5">
              <h3 className="text-xl font-bold text-ink" data-testid="settings-section-title">{current.label}</h3>
              {current.hint && <p className="mt-0.5 text-sm text-muted">{current.hint}</p>}
            </div>
          )}
          {children}
        </div>
      </div>
    </div>
  );
}
