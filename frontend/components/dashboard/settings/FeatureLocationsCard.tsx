"use client";

// Settings → General: where each customer-facing feature is switched on or off. Router things live on each
// router (so one router never changes another); account things live in their own settings page.

import Link from "next/link";
import { ArrowUpRight, Banknote, Cable, MessageSquare, PauseCircle, Percent, ShoppingCart, UserPlus, Wifi } from "lucide-react";

import { InfoTip } from "../shared/InfoTip";

const PLACES = [
  { icon: PauseCircle, feature: "Pause internet", where: "Each router", href: "/dashboards/configuration/routers" },
  { icon: ShoppingCart, feature: "Online voucher sales", where: "Router → Captive Portal", href: "/dashboards/configuration/routers" },
  { icon: UserPlus, feature: "Reseller applications", where: "Router → Captive Portal", href: "/dashboards/configuration/routers" },
  { icon: Banknote, feature: "Mobile money", where: "Configuration", href: "/dashboards/configuration/momo-integration" },
  { icon: Cable, feature: "PPPoE customers", where: "Configuration → PPPoE", href: "/dashboards/pppoe" },
  { icon: Wifi, feature: "PPPoE online sign-up", where: "Settings for all routers", href: "/dashboards/configuration/routers?settings=1" },
  { icon: Percent, feature: "Agent commission", where: "Each agent", href: "/dashboards/agents" },
  { icon: MessageSquare, feature: "SMS receipts", where: "Settings → SMS", href: "/dashboards/settings/sms" },
];

export function FeatureLocationsCard() {
  return (
    <section data-testid="feature-locations">
      <h3 className="mb-3 flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-faint">
        Switch features on or off
        <InfoTip label="Why are these elsewhere?">Router and login page settings are made on each router, so changing one router never changes another.</InfoTip>
      </h3>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {PLACES.map((p) => (
          <Link key={p.feature} href={p.href} className="group flex items-center gap-3 rounded-xl border border-line bg-surface p-3.5 hover:bg-soft">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-soft text-ink">
              <p.icon size={17} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold text-ink">{p.feature}</span>
              <span className="block truncate text-xs text-muted">{p.where}</span>
            </span>
            <ArrowUpRight size={15} className="shrink-0 text-faint group-hover:text-ink" />
          </Link>
        ))}
      </div>
    </section>
  );
}
