"use client";

import { useState } from "react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { usePortal } from "@/components/shared/portalView";
import { getSellablePackages } from "@/components/dashboard/agents/agentPackages";
import { PackagesHeader } from "@/components/dashboard/packages/PackagesHeader";
import { PackagesTable } from "@/components/dashboard/packages/PackagesTable";
import { RecentlyDeletedPackages } from "@/components/dashboard/packages/RecentlyDeletedPackages";

export default function PackagesPage() {
  const { packages: all, setPackageStatus, routers: ownRouters, cloudGateways, businessLocations } = useDashboard();
  const routers = [...ownRouters, ...cloudGateways];
  // An agent: what they can sell and what they made (not ones they only have old vouchers of).
  const portal = usePortal();
  const packages = portal && !portal.agent.isDefault ? [...new Set([...getSellablePackages(all, portal.agent), ...all.filter((p) => p.agentId === portal.agent.id)])] : all;
  const [filter, setFilter] = useState("All");
  const [routerFilter, setRouterFilter] = useState("All");
  const [siteFilter, setSiteFilter] = useState("All");

  const siteRouterIps =
    siteFilter !== "All" ? routers.filter((r) => r.siteId === siteFilter).map((r) => r.ip) : null;

  const filteredPackages = packages.filter((pkg) => {
    if (routerFilter !== "All" && !pkg.applyToAllSites && !pkg.routerIps.includes(routerFilter)) return false;
    if (siteRouterIps && !pkg.applyToAllSites && !siteRouterIps.some((ip) => pkg.routerIps.includes(ip))) return false;
    if (filter === "All") return true;
    if (filter === "Free Trial") return pkg.freeTrial;
    return pkg.status === filter;
  });

  return (
    <section className="w-full">
      <PackagesHeader
        packages={packages}
        activeFilter={filter}
        onFilterChange={setFilter}
        routers={siteFilter !== "All" ? routers.filter((r) => r.siteId === siteFilter) : routers}
        routerFilter={routerFilter}
        onRouterFilterChange={setRouterFilter}
        businessLocations={businessLocations}
        siteFilter={siteFilter}
        onSiteFilterChange={setSiteFilter}
      />
      <PackagesTable
        packages={filteredPackages}
        routers={routers}
        onSetStatus={setPackageStatus}
      />
      {!portal && <RecentlyDeletedPackages />}
    </section>
  );
}
