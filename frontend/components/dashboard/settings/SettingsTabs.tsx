"use client";

// Settings layout: one simple row of text tabs under the title (the less used ones under "More"),
// then the page itself.

import Link from "next/link";
import { useEffect, useRef, type ReactNode } from "react";
import {
  Bell,
  ChevronDown,
  BellRing,
  CreditCard,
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

type Item = { key: string; label: string; hint: string; icon: LucideIcon; href?: string };
type Group = { title: string; items: Item[] };

const GROUPS: Group[] = [
  {
    title: "Business",
    items: [
      { key: "general", label: "General", hint: "Name, logo, region and currency, agent commission.", icon: Settings },
      { key: "payments", label: "Payments", hint: "Mobile money (Hubtel) so customers can pay on the login page.", icon: CreditCard },
      { key: "hotspot", label: "Hotspot", hint: "Rules shared by all routers: voucher codes, devices, tethering, PPPoE sign-up.", icon: Wifi },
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
      { key: "voucher-cleanup", label: "Voucher clean-up", hint: "Remove old used or expired vouchers automatically.", icon: Trash2 },
    ],
  },
];

// Always in the header row; everything else is under "More".
const MAIN = ["general", "payments", "hotspot", "subscription", "sms", "security"];

const hrefOf = (item: Item) => item.href ?? (item.key === "general" ? "/dashboards/settings" : `/dashboards/settings/${item.key}`);

/** The settings menu and the chosen section. `showTitle` off when the page draws its own heading. */
export function SettingsTabs({ activeTab, children }: { activeTab: string; children?: ReactNode; showTitle?: boolean }) {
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

  const moreRef = useRef<HTMLDetailsElement>(null);
  // Close "More" when clicking anywhere else.
  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (moreRef.current && !moreRef.current.contains(e.target as Node)) moreRef.current.open = false;
    };
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, []);
  const items = groups.flatMap((g) => g.items);
  const main = items.filter((i) => MAIN.includes(i.key));
  const more = items.filter((i) => !MAIN.includes(i.key));
  const activeMore = more.find((i) => i.key === activeTab);
  const tab = (active: boolean) =>
    `shrink-0 whitespace-nowrap border-b-2 pb-3 pt-1 text-sm font-semibold transition ${
      active ? "border-primary text-ink" : "border-transparent text-muted hover:text-ink"
    }`;

  return (
    <div className="w-full">
      <BackLink />
      <h2 className="mb-4 text-3xl font-bold tracking-tight md:text-4xl">Settings</h2>

      {/* One plain row of tabs; the rest sit under "More". */}
      <nav aria-label="Settings" className="mb-6 flex items-end gap-6 border-b border-line" data-testid="settings-menu">
        <div className="-mb-px flex min-w-0 gap-6 overflow-x-auto [scrollbar-width:none]">
          {main.map((item) => (
            <Link
              key={item.key}
              href={hrefOf(item)}
              aria-current={item.key === activeTab ? "page" : undefined}
              data-testid={`settings-nav-${item.key}`}
              className={tab(item.key === activeTab)}
            >
              {item.label}
            </Link>
          ))}
        </div>
        {more.length > 0 && (
          <details ref={moreRef} className="group relative -mb-px shrink-0" data-testid="settings-more">
            <summary className={`flex cursor-pointer list-none items-center gap-1 ${tab(!!activeMore)} [&::-webkit-details-marker]:hidden`}>
              {activeMore ? activeMore.label : "More"}
              <ChevronDown size={14} className="transition group-open:rotate-180" />
            </summary>
            <div className="absolute right-0 z-30 mt-1 w-52 rounded-xl border border-line bg-surface p-1.5 shadow-lg">
              {more.map((item) => (
                <Link
                  key={item.key}
                  href={hrefOf(item)}
                  aria-current={item.key === activeTab ? "page" : undefined}
                  data-testid={`settings-nav-${item.key}`}
                  className={`block rounded-lg px-3 py-2 text-sm font-semibold ${
                    item.key === activeTab ? "bg-soft text-ink" : "text-ink-2 hover:bg-soft"
                  }`}
                >
                  {item.label}
                </Link>
              ))}
            </div>
          </details>
        )}
      </nav>

      {children}
    </div>
  );
}
