"use client";

// Payment → Plans: the plans side by side, the current one marked, and a one-line usage summary.

import { Check } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import type { SubscriptionPlan } from "@/components/dashboard/shared/types";
import { localizeAmountString } from "@/components/dashboard/shared/currency";
import { Figure, PaymentTabs } from "@/components/dashboard/payments/PaymentTabs";

const PLANS: Array<{ key: SubscriptionPlan; price: string; per: string; lines: string[] }> = [
  { key: "Starter", price: "GH₵ 0", per: "/ month", lines: ["Up to 200 vouchers a month", "1 router", "Vouchers & packages", "Basic support"] },
  { key: "Growth", price: "GH₵ 150", per: "/ month", lines: ["Up to 3,000 vouchers a month", "Up to 5 routers", "Multiple agents", "Priority support"] },
  { key: "Pro", price: "GH₵ 450", per: "/ month", lines: ["Unlimited vouchers", "Unlimited routers", "Reseller portal", "Dedicated account manager"] },
];

export default function PlansPage() {
  const { subscriptionPlan, setSubscriptionPlan, vouchers, packages } = useDashboard();
  const current = PLANS.find((p) => p.key === subscriptionPlan) ?? PLANS[1];

  return (
    <PaymentTabs active="plans">
      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <Figure label="Current plan" value={current.key} />
        <Figure label="Vouchers issued" value={vouchers.length} tip={`${current.key} allows: ${current.lines[0].toLowerCase()}.`} />
        <Figure label="Packages" value={packages.length} tip={`${current.key} allows: ${current.lines[1].toLowerCase()}.`} />
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        {PLANS.map((plan) => {
          const isCurrent = plan.key === subscriptionPlan;
          return (
            <article
              key={plan.key}
              data-testid={`plan-${plan.key}`}
              className={`flex flex-col rounded-2xl border p-5 ${isCurrent ? "border-primary bg-soft ring-1 ring-primary" : "border-line bg-surface"}`}
            >
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-ink">{plan.key}</h3>
                {isCurrent && <span className="rounded-full bg-primary px-2.5 py-0.5 text-xs font-bold text-on-primary">Current</span>}
              </div>
              <p className="mt-2">
                <span className="text-2xl font-black text-ink">{localizeAmountString(plan.price)}</span>
                <span className="text-sm text-muted"> {plan.per}</span>
              </p>
              <ul className="mt-4 flex-1 space-y-1.5 text-sm text-ink-2">
                {plan.lines.map((line) => (
                  <li key={line} className="flex items-center gap-2">
                    <Check size={14} className="shrink-0 text-emerald-600" />
                    {line}
                  </li>
                ))}
              </ul>
              <button
                type="button"
                disabled={isCurrent}
                onClick={() => setSubscriptionPlan(plan.key)}
                className="mt-5 w-full rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-on-primary hover:bg-primary-hover disabled:cursor-default disabled:bg-transparent disabled:text-muted"
              >
                {isCurrent ? "Your plan" : `Choose ${plan.key}`}
              </button>
            </article>
          );
        })}
      </div>
    </PaymentTabs>
  );
}
