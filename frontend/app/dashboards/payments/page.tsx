"use client";

// Payment → Plans: the real HotspotPro plans, live from the server. While the platform is not charging,
// every business is on the Free plan with everything included. Standard is the flat monthly fee;
// Pro is Standard plus hiding "Powered by Great PJ Enterprise". Plans are set by HotspotPro, not picked here.

import { Check } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { Figure, PaymentTabs } from "@/components/dashboard/payments/PaymentTabs";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { money, sym } from "@/components/dashboard/shared/currency";
import { billingMoney, useBilling } from "@/components/dashboard/shared/useBilling";
import { useAccess } from "@/components/dashboard/shared/useAccess";

type PlanKey = "Free" | "Standard" | "Pro";

const EVERYTHING = ["Unlimited vouchers and packages", "Unlimited routers and sites", "Agents, PPPoE and mobile money", "Captive portal designer"];

export default function PlansPage() {
  const { vouchers, packages, routers, subscription } = useDashboard();
  const access = useAccess();
  const billing = useBilling();
  const fee = billing?.monthlyFee ?? subscription.monthlyFee;
  const feeText = billing ? billingMoney(fee, billing.currency) : `${sym()} ${fee.toFixed(2)}`;
  // Free while HotspotPro is not charging; otherwise the plan the platform set for this business.
  const current: PlanKey | null = !access ? null : access.mode === "free" ? "Free" : access.plan === "Pro" ? "Pro" : "Standard";

  const PLANS: Array<{ key: PlanKey; price: string; per: string; lines: string[]; tip: string }> = [
    { key: "Free", price: money(0), per: "for now", lines: [...EVERYTHING, "Nothing to pay"], tip: "HotspotPro is free while it is being built. Everything works and your Wi-Fi never switches off for payment." },
    { key: "Standard", price: feeText, per: "/ month", lines: [...EVERYTHING, "Free trial first, 7 days' grace"], tip: "One flat monthly fee once charging starts. No commission on your sales." },
    { key: "Pro", price: feeText, per: "/ month", lines: ["Everything in Standard", "Hide “Powered by Great PJ Enterprise” on your login page"], tip: "Standard plus premium options. Set by HotspotPro on request." },
  ];

  return (
    <PaymentTabs active="plans">
      <div className="mb-6 grid gap-3 sm:grid-cols-4">
        <Figure label="Your plan" value={current ?? "…"} tone={current === "Free" ? "good" : undefined} />
        <Figure label="Vouchers" value={vouchers.length} />
        <Figure label="Packages" value={packages.length} />
        <Figure label="Routers" value={routers.length} />
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        {PLANS.map((plan) => {
          const isCurrent = plan.key === current;
          return (
            <article
              key={plan.key}
              data-testid={`plan-${plan.key}`}
              className={`flex flex-col rounded-2xl border p-5 ${isCurrent ? "border-primary bg-soft ring-1 ring-primary" : "border-line bg-surface"}`}
            >
              <div className="flex items-center justify-between">
                <h3 className="flex items-center gap-1.5 text-base font-bold text-ink">
                  {plan.key}
                  <InfoTip label={`About ${plan.key}`}>{plan.tip}</InfoTip>
                </h3>
                {isCurrent && <span className="rounded-full bg-primary px-2.5 py-0.5 text-xs font-bold text-on-primary">Your plan</span>}
              </div>
              <p className="mt-2">
                <span className="text-2xl font-black text-ink">{plan.price}</span>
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
              <p className="mt-5 text-center text-xs font-semibold text-muted">
                {isCurrent ? "You are on this plan" : plan.key === "Free" ? "Ended when charging starts" : "Starts when charging starts"}
              </p>
            </article>
          );
        })}
      </div>
    </PaymentTabs>
  );
}
