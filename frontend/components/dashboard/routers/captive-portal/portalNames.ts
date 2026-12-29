// Which name heads a router's login page (backend: nameOnPortal in src/server/hotspotPages.ts).

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import type { RouterInfo } from "@/components/dashboard/data/dashboard-data";
import type { CaptivePortalConfig } from "@/components/dashboard/shared/types";
import { loginDnsFromRouter } from "../reprovisionCommand";

export function usePortalNames(router: RouterInfo, config: Pick<CaptivePortalConfig, "portalNameFrom" | "businessNameOverride" | "logoText">) {
  const { branding, businessLocations } = useDashboard();
  const own = router.name.split(" (")[0];
  const site = businessLocations.find((s) => s.id === router.siteId)?.name ?? "";
  const from = config.portalNameFrom || (config.businessNameOverride.trim() || config.logoText.trim() ? "own" : "router");
  const choices = [
    { id: "router", label: "Router name", name: own },
    // The same words twice is no choice.
    ...(site && site !== own || from === "site" ? [{ id: "site", label: "Site name", name: site || own }] : []),
    ...(branding.businessName?.trim() || from === "business" ? [{ id: "business", label: "Business name", name: branding.businessName?.trim() || own }] : []),
    { id: "dns", label: "DNS name", name: loginDnsFromRouter(router.name, router.dnsName) },
    { id: "own", label: "Custom name", name: config.businessNameOverride.trim() },
  ];
  const shown = from === "own" ? config.businessNameOverride.trim() || config.logoText.trim() || own : choices.find((c) => c.id === from)?.name || own;
  return { from, choices, shown };
}
