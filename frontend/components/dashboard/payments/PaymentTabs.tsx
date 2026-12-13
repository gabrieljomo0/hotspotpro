"use client";

// Payment: Plans and your Subscription (with payment history under it), as two tabs under one title.
// Kept plain: short labels and figures; anything that needs explaining sits behind an (i).

import Link from "next/link";
import type { ReactNode } from "react";

import { BackLink } from "@/components/dashboard/shared/BackLink";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";

const TABS = [
  { key: "plans", label: "Plans", href: "/dashboards/payments" },
  { key: "subscription", label: "Subscription", href: "/dashboards/payments/subscription" },
  { key: "agents", label: "Agent Payments", href: "/dashboards/payments/agents" },
] as const;

export function PaymentTabs({ active, children }: { active: (typeof TABS)[number]["key"]; children: ReactNode }) {
  return (
    <section className="w-full max-w-5xl">
      <BackLink />
      <h2 className="mb-4 flex items-center gap-2 text-3xl font-bold tracking-tight md:text-4xl">
        Payment
        <InfoTip label="About Payment">
          Plans and your subscription: what you pay HotspotPro. Agent payments: money your agents paid you, and what you paid them.
        </InfoTip>
      </h2>
      <nav aria-label="Payment" className="mb-6 flex gap-6 border-b border-line" data-testid="payment-tabs">
        {TABS.map((t) => {
          const on = t.key === active;
          return (
            <Link
              key={t.key}
              href={t.href}
              aria-current={on ? "page" : undefined}
              data-testid={`payment-tab-${t.key}`}
              className={`-mb-px border-b-2 pb-3 text-sm font-semibold transition ${
                on ? "border-primary text-ink" : "border-transparent text-muted hover:text-ink"
              }`}
            >
              {t.label}
            </Link>
          );
        })}
      </nav>
      {children}
    </section>
  );
}

/** One small figure: label, value and an optional (i). */
export function Figure({ label, value, tip, tone }: { label: string; value: ReactNode; tip?: ReactNode; tone?: "good" | "warn" | "bad" }) {
  const color = tone === "bad" ? "text-red-600" : tone === "warn" ? "text-amber-600" : tone === "good" ? "text-emerald-600" : "text-ink";
  return (
    <div className="rounded-xl border border-line bg-surface px-4 py-3">
      <p className="flex items-center gap-1 text-xs font-semibold text-muted">
        {label}
        {tip && <InfoTip label={`About ${label}`}>{tip}</InfoTip>}
      </p>
      <p className={`mt-0.5 text-lg font-bold ${color}`}>{value}</p>
    </div>
  );
}
