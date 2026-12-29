"use client";

// Settings header: every Settings page as one row of tabs (scrolls sideways on phones).

import Link from "next/link";
import type { ReactNode } from "react";
import {
  Ban,
  CreditCard,
  Link2,
  Megaphone,
  MessageSquare,
  Settings,
  Shield,
  Wrench,
  type LucideIcon,
} from "lucide-react";

import { canUse } from "@/components/dashboard/shared/features";
import { moneyIsTheirs, noConfiguration, staffSettingsTab, useMe } from "@/components/dashboard/shared/useMe";

type Tab = { key: string; label: string; icon: LucideIcon; href?: string };

// One row of tabs. "Messages & alerts" (key sms) holds what used to be SMS, Notifications, WhatsApp and Alerts.
const TABS: Tab[] = [
  { key: "general", label: "General", icon: Settings },
  { key: "payments", label: "Payments", icon: CreditCard },
  // SMS, router-off texts, bell alerts, sender names and the agents' WhatsApp group, all on one page.
  { key: "sms", label: "Messages & alerts", icon: MessageSquare },
  { key: "security", label: "Security", icon: Shield },
  // Websites the WiFi customers may not open (and the adult filter).
  { key: "adverts", label: "Adverts", icon: Megaphone },
  { key: "site-blocking", label: "Site blocking", icon: Ban },
  { key: "sites", label: "Sites", icon: Link2 },
];

// Configuration stays with the person who set the business up.
const LOCKED = new Set(["domain", "sites", "hotspot", "captive-portal"]);

/** Settings title, one row of tabs, then the chosen page. */
export function SettingsTabs({ activeTab, children }: { activeTab: string; children?: ReactNode; showTitle?: boolean }) {
  const me = useMe();
  const client = noConfiguration(me);
  const tabs = [
    ...TABS.filter((t) => (t.key !== "adverts" || canUse(me, "portal-ads")) && !(client && LOCKED.has(t.key)) && !(t.key === "payments" && moneyIsTheirs(me)) && staffSettingsTab(me, t.key)),
    // "Support access" is only for a business someone set up for this owner.
    ...(me?.managed ? [{ key: "support-access", label: "Support access", icon: Wrench }] : []),
  ];
  const active = ["notifications", "alerts", "whatsapp"].includes(activeTab) ? "sms" : activeTab;

  return (
    <div className="w-full">
      <h2 className="mb-4 text-3xl font-bold tracking-tight md:text-4xl">Settings</h2>
      <nav aria-label="Settings" className="mb-6 overflow-x-auto border-b border-line" data-testid="settings-menu">
        <div className="flex min-w-max gap-1">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const on = tab.key === active;
            return (
              <Link
                key={tab.key}
                href={tab.href ?? (tab.key === "general" ? "/dashboards/settings" : `/dashboards/settings/${tab.key}`)}
                aria-current={on ? "page" : undefined}
                data-testid={`settings-nav-${tab.key}`}
                className={`-mb-px inline-flex items-center gap-2 border-b-2 px-4 py-3 text-sm font-semibold transition ${
                  on ? "border-primary text-ink" : "border-transparent text-muted hover:text-ink"
                }`}
              >
                <Icon size={16} className="shrink-0" />
                {tab.label}
              </Link>
            );
          })}
        </div>
      </nav>
      {children}
    </div>
  );
}
