"use client";

// Top of the Packages page: title, the three main buttons, and the status tiles (each tile is also
// the filter, like the Routers page) plus the site / router choosers.

import { useState } from "react";
import Link from "@/components/shared/AppLink";
import { useRouter } from "@/components/shared/useAppRouter";
import dynamic from "next/dynamic";
import { Plus, Zap, HelpCircle } from "lucide-react";

import { usePortal } from "@/components/shared/portalView";
import type { Package } from "../shared/types";
import type { RouterInfo } from "../data/dashboard-data";
import type { PackageTemplate } from "./packageTemplates";
import { InfoTip } from "../shared/InfoTip";
import { useDashboard } from "../context/DashboardContext";

// Both are occasional-use popups (a template picker and a help guide) —
// no reason to ship their code on every visit to the packages page.
const QuickTemplatesModal = dynamic(
  () => import("./QuickTemplatesModal").then((m) => m.QuickTemplatesModal),
  { ssr: false },
);
const PackageGuideModal = dynamic(
  () => import("./PackageGuideModal").then((m) => m.PackageGuideModal),
  { ssr: false },
);

export function PackagesHeader({
  packages,
  activeFilter,
  onFilterChange,
  routers,
  routerFilter,
  onRouterFilterChange,
  businessLocations,
  siteFilter,
  onSiteFilterChange,
}: {
  packages: Package[];
  activeFilter: string;
  onFilterChange: (filter: string) => void;
  routers: RouterInfo[];
  routerFilter: string;
  onRouterFilterChange: (routerIp: string) => void;
  businessLocations: { id: string; name: string }[];
  siteFilter: string;
  onSiteFilterChange: (siteId: string) => void;
}) {
  const router = useRouter();
  const { packageTemplates, deletePackageTemplate, setPackageTemplateForAgents, agents } = useDashboard();
  const portal = usePortal();
  const ordinary = portal && !portal.agent.isDefault ? portal.agent : null;
  const canCreate = !portal || portal.can("packages.create");
  const [guideOpen, setGuideOpen] = useState(false);
  const [templatesOpen, setTemplatesOpen] = useState(false);

  function handleUseTemplate(template: PackageTemplate) {
    setTemplatesOpen(false);
    router.push(`/dashboards/packages/create?template=${template.key}`);
  }

  const tiles: { key: string; label: string; count: number; dot: string }[] = [
    { key: "All", label: "All packages", count: packages.length, dot: "var(--hp-ink-2)" },
    { key: "Active", label: "Active", count: packages.filter((p) => p.status === "Active").length, dot: "#16a34a" },
    { key: "Hidden", label: "Hidden", count: packages.filter((p) => p.status === "Hidden").length, dot: "#f59e0b" },
    { key: "Disabled", label: "Disabled", count: packages.filter((p) => p.status === "Disabled").length, dot: "#dc2626" },
    { key: "Free Trial", label: "Free trial", count: packages.filter((p) => p.freeTrial).length, dot: "#2563eb" },
  ];

  const selectClass =
    "h-10 rounded-xl border border-line bg-surface px-3 text-sm font-semibold text-ink-2 outline-none focus:border-focus";

  return (
    <div className="mb-5">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
        <h2 className="flex items-center gap-2 text-3xl font-bold tracking-tight md:text-4xl">
          Packages
          <InfoTip label="About packages">
            Create pricing plans, set speeds, and configure schedules for every router and site you sell on. Quick Templates fills in a ready-made plan; Package Guide explains every setting.
          </InfoTip>
        </h2>

        <div className="flex flex-wrap items-center gap-2">
          {canCreate && <Link
            href="/dashboards/packages/create"
            className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-on-primary hover:bg-primary-hover"
          >
            <Plus size={16} />
            Create Package
          </Link>}
          {canCreate && <button
            type="button"
            onClick={() => setTemplatesOpen(true)}
            className="inline-flex items-center gap-2 rounded-xl border border-line bg-surface px-4 py-2.5 text-sm font-semibold text-ink-2 hover:bg-soft"
          >
            <Zap size={16} />
            Quick Templates
          </button>}
          <button
            type="button"
            onClick={() => setGuideOpen(true)}
            className="inline-flex items-center gap-2 rounded-xl border border-line bg-surface px-4 py-2.5 text-sm font-semibold text-ink-2 hover:bg-soft"
          >
            <HelpCircle size={16} />
            Package Guide
          </button>
        </div>
      </div>

      {/* Status summary: each tile is also the filter */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5" data-testid="package-filters">
        {tiles.map((tile) => {
          const active = activeFilter === tile.key;
          return (
            <button
              type="button"
              key={tile.key}
              onClick={() => onFilterChange(tile.key)}
              aria-pressed={active}
              data-testid={`package-filter-${tile.key.toLowerCase().replace(" ", "-")}`}
              className={`rounded-xl border px-4 py-3 text-left transition ${tile.key === "All" ? "col-span-2 sm:col-span-1" : ""} ${
                active ? "border-focus bg-surface shadow-sm ring-1 ring-focus" : "border-line bg-surface hover:border-line-strong"
              }`}
            >
              <span className="flex items-center gap-1.5 text-xs font-semibold text-muted">
                <span className="h-2 w-2 rounded-full" style={{ background: tile.dot }} />
                {tile.label}
              </span>
              <span className="mt-0.5 block text-2xl font-black tabular-nums text-ink">{tile.count}</span>
            </button>
          );
        })}
      </div>

      {(businessLocations.length > 1 || routers.length > 1) && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-muted">
            Show packages for
            <InfoTip label="About these choosers">A package shows here when it is sold on the chosen site or router. Universal packages show for every site.</InfoTip>
          </span>
          {businessLocations.length > 1 && (
            <select
              value={siteFilter}
              onChange={(event) => {
                onSiteFilterChange(event.target.value);
                onRouterFilterChange("All");
              }}
              className={selectClass}
              aria-label="Site"
            >
              <option value="All">All Sites</option>
              {businessLocations.map((site) => (
                <option key={site.id} value={site.id}>
                  {site.name}
                </option>
              ))}
            </select>
          )}
          {routers.length > 1 && (
            <select
              value={routerFilter}
              onChange={(event) => onRouterFilterChange(event.target.value)}
              className={selectClass}
              aria-label="Router"
            >
              <option value="All">All Routers</option>
              {routers.map((r) => (
                <option key={r.ip} value={r.ip}>
                  {r.name.split(" (")[0]}
                </option>
              ))}
            </select>
          )}
        </div>
      )}

      <QuickTemplatesModal
        open={templatesOpen}
        onClose={() => setTemplatesOpen(false)}
        onUseTemplate={handleUseTemplate}
        saved={ordinary ? packageTemplates.filter((t) => t.forAgents || t.ownerAgentId === ordinary.id) : packageTemplates}
        canManageSaved={!ordinary}
        onDeleteSaved={deletePackageTemplate}
        onToggleSavedForAgents={setPackageTemplateForAgents}
        ownerName={(id) => {
          if (id === ordinary?.id) return "you";
          const agent = agents.find((a) => a.id === id);
          return !agent || agent.isDefault ? "Admin" : agent.name;
        }}
      />
      <PackageGuideModal open={guideOpen} onClose={() => setGuideOpen(false)} />
    </div>
  );
}
