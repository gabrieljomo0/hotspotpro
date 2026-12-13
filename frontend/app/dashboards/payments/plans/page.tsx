"use client";

import { localizeAmountString } from "@/components/dashboard/shared/currency";
import { Check } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import type { SubscriptionPlan } from "@/components/dashboard/shared/types";
import { PaymentTabs } from "@/components/dashboard/payments/PaymentTabs";

const PLANS: Array<{
  key: SubscriptionPlan;
  price: string;
  voucherLimit: string;
  routerLimit: string;
  features: string[];
}> = [
  {
    key: "Starter",
    price: "GH₵ 0 / month",
    voucherLimit: "Up to 200 vouchers/month",
    routerLimit: "1 router",
    features: ["Vouchers & packages", "Basic support"],
  },
  {
    key: "Growth",
    price: "GH₵ 150 / month",
    voucherLimit: "Up to 3,000 vouchers/month",
    routerLimit: "Up to 5 routers",
    features: [
      "Vouchers & packages",
      "Multiple agent profiles",
      "Priority support",
    ],
  },
  {
    key: "Pro",
    price: "GH₵ 450 / month",
    voucherLimit: "Unlimited vouchers",
    routerLimit: "Unlimited routers",
    features: [
      "Everything in Growth",
      "Reseller portal",
      "Dedicated account manager",
    ],
  },
];

export default function SubscriptionPage() {
  const { subscriptionPlan, setSubscriptionPlan, vouchers, packages } =
    useDashboard();

  const currentPlan = PLANS.find((p) => p.key === subscriptionPlan) ?? PLANS[1];

  return (
    <PaymentTabs active="plans">
      <div className="mb-6">
        <h3 className="text-xl font-bold text-ink">Plans</h3>
        <p className="text-sm text-muted">What each plan includes, and your usage on the current one.</p>
      </div>

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-line bg-surface p-5 shadow-[0_8px_24px_rgba(26,26,26,0.06)]">
          <p className="text-xs font-medium text-muted">Current Plan</p>
          <p className="mt-1 text-2xl font-bold text-ink">
            {subscriptionPlan}
          </p>
          <p className="mt-1 text-xs text-muted">{localizeAmountString(currentPlan.price)}</p>
        </div>
        <div className="rounded-2xl border border-line bg-surface p-5 shadow-[0_8px_24px_rgba(26,26,26,0.06)]">
          <p className="text-xs font-medium text-muted">
            Vouchers Issued
          </p>
          <p className="mt-1 text-2xl font-bold text-ink">
            {vouchers.length}
          </p>
          <p className="mt-1 text-xs text-muted">
            {currentPlan.voucherLimit}
          </p>
        </div>
        <div className="rounded-2xl border border-line bg-surface p-5 shadow-[0_8px_24px_rgba(26,26,26,0.06)]">
          <p className="text-xs font-medium text-muted">
            Packages Configured
          </p>
          <p className="mt-1 text-2xl font-bold text-ink">
            {packages.length}
          </p>
          <p className="mt-1 text-xs text-muted">{currentPlan.routerLimit}</p>
        </div>
      </div>

      <div className="grid gap-5 md:grid-cols-3">
        {PLANS.map((plan) => {
          const isCurrent = plan.key === subscriptionPlan;

          return (
            <article
              key={plan.key}
              className={`rounded-2xl border p-6 shadow-[0_8px_24px_rgba(26,26,26,0.06)] ${
                isCurrent
                  ? "border-focus bg-soft"
                  : "border-line bg-surface"
              }`}
            >
              <h3 className="text-lg font-black text-ink">
                {plan.key}
              </h3>
              <p className="mt-1 text-sm text-muted">{localizeAmountString(plan.price)}</p>

              <ul className="mt-5 space-y-2 text-sm text-ink-2">
                <li className="flex items-center gap-2">
                  <Check size={15} className="text-emerald-600" />
                  {plan.voucherLimit}
                </li>
                <li className="flex items-center gap-2">
                  <Check size={15} className="text-emerald-600" />
                  {plan.routerLimit}
                </li>
                {plan.features.map((feature) => (
                  <li key={feature} className="flex items-center gap-2">
                    <Check size={15} className="text-emerald-600" />
                    {feature}
                  </li>
                ))}
              </ul>

              <button
                type="button"
                disabled={isCurrent}
                onClick={() => setSubscriptionPlan(plan.key)}
                className="mt-6 w-full rounded-xl bg-primary px-5 py-3 text-sm font-bold text-on-primary hover:bg-primary-hover disabled:cursor-not-allowed disabled:bg-line disabled:text-faint"
              >
                {isCurrent ? "Current Plan" : `Switch to ${plan.key}`}
              </button>
            </article>
          );
        })}
      </div>
    </PaymentTabs>
  );
}
