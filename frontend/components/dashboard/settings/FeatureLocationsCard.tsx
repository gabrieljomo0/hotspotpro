"use client";

// Settings → General: where each customer-facing feature is switched on or off. Router things live on each
// router (so one router never changes another); account things live in their own settings page.

import Link from "next/link";
import { ArrowRight } from "lucide-react";

const PLACES: { feature: string; where: string; href: string }[] = [
  { feature: "Pause or resume internet", where: "Each router → Pause Internet", href: "/dashboards/configuration/routers" },
  { feature: "PPPoE customers", where: "Configuration → PPPoE", href: "/dashboards/pppoe" },
  { feature: "Online voucher sales on the login page", where: "Each router → Captive Portal → Customer Experience", href: "/dashboards/configuration/routers" },
  { feature: "Mobile money payments", where: "Configuration → Mobile Money", href: "/dashboards/configuration/momo-integration" },
  { feature: "Reseller application on the login page", where: "Each router → Captive Portal → Customer Experience", href: "/dashboards/configuration/routers" },
  { feature: "Agent commission", where: "Agents → each agent → Commission", href: "/dashboards/agents" },
  { feature: "PPPoE online sign-up", where: "Routers → Settings for all routers → PPPoE sign-up", href: "/dashboards/configuration/routers?settings=1" },
  { feature: "SMS receipts and reminders", where: "Settings → SMS", href: "/dashboards/settings/sms" },
];

export function FeatureLocationsCard() {
  return (
    <article className="mt-6 rounded-2xl border border-line bg-surface p-6 shadow-sm md:p-8" data-testid="feature-locations">
      <h3 className="text-lg font-bold text-ink">Where to switch features on or off</h3>
      <p className="mt-1 text-sm text-muted">Router and login page settings are made on each router, so they never change another router.</p>
      <div className="mt-4 divide-y divide-line-soft">
        {PLACES.map((p) => (
          <Link key={p.feature} href={p.href} className="flex items-center justify-between gap-3 py-3 text-sm hover:bg-soft">
            <span className="font-semibold text-ink">{p.feature}</span>
            <span className="flex items-center gap-1.5 text-right text-xs text-muted">
              {p.where}
              <ArrowRight size={13} />
            </span>
          </Link>
        ))}
      </div>
    </article>
  );
}
