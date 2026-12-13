"use client";

// Payment: everything about paying HotspotPro in one place — your subscription, what you have paid,
// and the plans — as three tabs under one title.

import Link from "next/link";
import type { ReactNode } from "react";
import { CalendarClock, History, Layers } from "lucide-react";

import { BackLink } from "@/components/dashboard/shared/BackLink";

const TABS = [
  { key: "subscription", label: "Subscription", icon: CalendarClock, href: "/dashboards/payments" },
  { key: "history", label: "Payment History", icon: History, href: "/dashboards/payments/history" },
  { key: "plans", label: "Plans", icon: Layers, href: "/dashboards/payments/plans" },
] as const;

export function PaymentTabs({ active, children }: { active: (typeof TABS)[number]["key"]; children: ReactNode }) {
  return (
    <section className="w-full">
      <BackLink />
      <h2 className="mb-1 text-3xl font-bold tracking-tight md:text-4xl">Payment</h2>
      <p className="mb-4 text-sm text-muted md:text-base">Your HotspotPro subscription, what you have paid, and the plans.</p>
      <nav aria-label="Payment" className="mb-6 inline-flex flex-wrap gap-1.5 rounded-xl border border-line bg-soft p-1.5" data-testid="payment-tabs">
        {TABS.map((t) => {
          const Icon = t.icon;
          const on = t.key === active;
          return (
            <Link
              key={t.key}
              href={t.href}
              aria-current={on ? "page" : undefined}
              data-testid={`payment-tab-${t.key}`}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold transition ${
                on ? "bg-surface text-ink shadow-sm ring-1 ring-line" : "text-muted hover:bg-surface hover:text-ink"
              }`}
            >
              <Icon size={15} />
              {t.label}
            </Link>
          );
        })}
      </nav>
      {children}
    </section>
  );
}
