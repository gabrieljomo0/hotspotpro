"use client";

// Settings header: two small boxes side by side — "Account" (your whole admin account) and
// "Business" (can differ per business) — each with its pages as compact tabs. Stacks on phones.

import Link from "next/link";
import type { ReactNode } from "react";
import {
  Bell,
  BellRing,
  CreditCard,
  Globe,
  History,
  Link2,
  MessageCircle,
  MessageSquare,
  Receipt,
  Settings,
  Shield,
  Star,
  Trash2,
  Wifi,
  Wrench,
  type LucideIcon,
} from "lucide-react";

import { isClientView, useMe } from "@/components/dashboard/shared/useMe";
import { BackLink } from "@/components/dashboard/shared/BackLink";

type Tab = { key: string; label: string; icon: LucideIcon };

const ACCOUNT_TABS: Tab[] = [
  { key: "general", label: "General", icon: Settings },
  { key: "subscription", label: "Subscription", icon: Receipt },
  { key: "payment-history", label: "Payment History", icon: History },
  { key: "sms", label: "SMS", icon: MessageSquare },
  { key: "whatsapp", label: "WhatsApp", icon: MessageCircle },
  { key: "notifications", label: "Notifications", icon: Bell },
  { key: "alerts", label: "Alerts", icon: BellRing },
  { key: "security", label: "Security", icon: Shield },
  { key: "sites", label: "Sites", icon: Link2 },
];

const BUSINESS_TABS: Tab[] = [
  { key: "payments", label: "Payments", icon: CreditCard },
  { key: "hotspot", label: "Hotspot", icon: Wifi },
  { key: "captive-portal", label: "Captive Portal", icon: Globe },
  { key: "loyalty", label: "Loyalty", icon: Star },
  { key: "voucher-cleanup", label: "Voucher Cleanup", icon: Trash2 },
];

// Configuration stays with the person who set the business up.
const LOCKED = new Set(["domain", "sites", "hotspot", "captive-portal"]);

function Box({ title, tabs, activeTab }: { title: string; tabs: Tab[]; activeTab: string }) {
  return (
    <div className="flex-1 rounded-xl border border-line bg-soft p-3">
      <p className="mb-2 px-1 text-[11px] font-bold uppercase tracking-wider text-muted">{title}</p>
      <div className="flex flex-wrap gap-1.5">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = tab.key === activeTab;
          return (
            <Link
              key={tab.key}
              href={tab.key === "general" ? "/dashboards/settings" : `/dashboards/settings/${tab.key}`}
              aria-current={active ? "page" : undefined}
              data-testid={`settings-nav-${tab.key}`}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                active ? "bg-surface text-ink shadow-sm ring-1 ring-line" : "text-muted hover:bg-surface hover:text-ink"
              }`}
            >
              <Icon size={14} className="shrink-0" />
              {tab.label}
            </Link>
          );
        })}
      </div>
    </div>
  );
}

/** Settings title, the two boxes of tabs, then the chosen page. */
export function SettingsTabs({ activeTab, children }: { activeTab: string; children?: ReactNode; showTitle?: boolean }) {
  const me = useMe();
  const client = isClientView(me) || !!me?.managed;
  const accountTabs = [
    ...ACCOUNT_TABS.filter((t) => !(client && LOCKED.has(t.key))),
    // "Support access" is only for a business someone set up for this owner.
    ...(me?.managed ? [{ key: "support-access", label: "Support access", icon: Wrench }] : []),
  ];
  const businessTabs = BUSINESS_TABS.filter((t) => !(client && LOCKED.has(t.key)));

  return (
    <div className="w-full">
      <BackLink />
      <h2 className="mb-4 text-3xl font-bold tracking-tight md:text-4xl">Settings</h2>
      <nav aria-label="Settings" className="mb-6 flex flex-col gap-3 lg:flex-row" data-testid="settings-menu">
        <Box title="Account" tabs={accountTabs} activeTab={activeTab} />
        <Box title="Business" tabs={businessTabs} activeTab={activeTab} />
      </nav>
      {children}
    </div>
  );
}
