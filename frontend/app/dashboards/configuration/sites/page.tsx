"use client";

// Configuration → Sites: one line per site (shop / business location), laid out like the Routers list.

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Building2, ChevronRight, Plus, Search, Trash2 } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { AddSiteModal } from "@/components/dashboard/sites/AddSiteModal";
import { useDeleteSite } from "@/components/dashboard/sites/useDeleteSite";

export default function SitesPage() {
  const { businessLocations, routers, agents, accessPoints } = useDashboard();
  const navigate = useRouter();
  const deleteSite = useDeleteSite();
  const [addOpen, setAddOpen] = useState(false);
  const [query, setQuery] = useState("");

  const q = query.trim().toLowerCase();
  const visible = businessLocations.filter((site) => !q || site.name.toLowerCase().includes(q));
  const unassigned = routers.filter((r) => !r.siteId || !businessLocations.some((s) => s.id === r.siteId)).length;

  return (
    <section className="w-full">
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <h1 className="flex items-center gap-2 text-3xl font-black tracking-tight text-ink md:text-4xl">
          Sites
          <InfoTip label="About sites">
            A site is one shop or business location. Group its routers, the agents working there and its access points under it,
            then open the site for its settings and the full picture.
          </InfoTip>
        </h1>
        <button
          type="button"
          data-testid="site-add"
          onClick={() => setAddOpen(true)}
          className="ml-auto inline-flex shrink-0 items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-on-primary hover:bg-primary-hover"
        >
          <Plus size={16} />
          Add Site
        </button>
      </div>

      <div className="overflow-hidden rounded-2xl border border-line bg-surface" data-testid="sites-list">
        {/* Count + search, like the Routers list */}
        <div className="flex flex-wrap items-center gap-3 border-b border-line px-5 py-3">
          <span className="text-sm text-muted">
            <b className="text-ink">{businessLocations.length}</b> site{businessLocations.length === 1 ? "" : "s"}
            {unassigned > 0 && (
              <>
                {" "}
                · <b className="text-ink">{unassigned}</b> router{unassigned === 1 ? "" : "s"} not on a site
              </>
            )}
          </span>
          <div className="relative ml-auto w-full sm:w-64">
            <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-faint" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search sites…"
              aria-label="Search sites"
              className="h-9 w-full rounded-lg border border-line-strong bg-surface pl-8 pr-3 text-sm outline-none focus:border-focus"
            />
          </div>
        </div>

        {visible.length === 0 ? (
          <div className="px-5 py-14 text-center" data-testid="sites-empty">
            <Building2 size={28} className="mx-auto text-faint" />
            <p className="mt-2 text-sm font-semibold text-ink">{businessLocations.length === 0 ? "No sites yet" : "Nothing matches"}</p>
            {businessLocations.length === 0 ? (
              <button type="button" onClick={() => setAddOpen(true)} className="mt-1 text-xs font-semibold text-ink underline">
                Add your first site
              </button>
            ) : (
              <p className="mt-0.5 text-xs text-muted">Try another search.</p>
            )}
          </div>
        ) : (
          <>
            {/* Column labels (wide screens only) */}
            <div className="hidden gap-4 border-b border-line-soft bg-soft/40 px-5 py-2 text-[11px] font-bold uppercase tracking-wide text-faint lg:grid lg:grid-cols-[minmax(0,2fr)_110px_minmax(0,1.6fr)_90px_110px_minmax(0,1fr)_auto]">
              <span>Site</span>
              <span>Status</span>
              <span>Routers</span>
              <span>Agents</span>
              <span className="whitespace-nowrap">Access points</span>
              <span>Wi-Fi name</span>
              <span className="w-[120px]">
                <span className="sr-only">Open or delete</span>
              </span>
            </div>
            <ul className="divide-y divide-line-soft">
              {visible.map((site) => {
                const siteRouters = routers.filter((r) => r.siteId === site.id);
                const siteRouterIps = siteRouters.map((r) => r.ip);
                const onlineRouters = siteRouters.filter((r) => r.status === "Online").length;
                const siteAgents = agents.filter((a) => a.routerIp && siteRouterIps.includes(a.routerIp));
                const siteAps = accessPoints.filter((ap) => ap.siteId === site.id || (ap.routerIp && siteRouterIps.includes(ap.routerIp)));
                const href = `/dashboards/configuration/sites/${site.id}`;
                const label = (text: string) => <span className="mr-1.5 text-[11px] font-semibold text-faint lg:hidden">{text}:</span>;
                return (
                  <li
                    key={site.id}
                    data-testid="site-row"
                    onClick={() => navigate.push(href)}
                    className="grid cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-5 py-4 text-sm transition hover:bg-soft/50 lg:grid-cols-[minmax(0,2fr)_110px_minmax(0,1.6fr)_90px_110px_minmax(0,1fr)_auto]"
                  >
                    {/* Site */}
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-soft text-ink-2">
                        <Building2 size={16} />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-ink">{site.name}</p>
                        <p className="text-xs text-muted">Since {site.createdAt}</p>
                      </div>
                    </div>

                    {/* Open (top-right on small screens, last column on wide) */}
                    <div className="col-start-2 row-start-1 flex items-center justify-end gap-2 lg:col-start-7 lg:w-[120px]">
                      <Link
                        href={href}
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex items-center gap-1 rounded-lg border border-line-strong px-3 py-1.5 text-xs font-semibold text-ink-2 hover:bg-soft"
                      >
                        Open <ChevronRight size={13} />
                      </Link>
                      <button
                        type="button"
                        data-testid="site-delete"
                        aria-label={`Delete ${site.name}`}
                        title="Delete this site"
                        onClick={(e) => { e.stopPropagation(); void deleteSite(site.id); }}
                        className="rounded-lg border border-line-strong p-1.5 hover:bg-soft"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>

                    {/* Status */}
                    <div className="col-span-2 lg:col-span-1 lg:col-start-2 lg:row-start-1">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-bold ${
                          site.enabled ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-600"
                        }`}
                      >
                        <span className={`h-1.5 w-1.5 rounded-full ${site.enabled ? "bg-emerald-500" : "bg-red-500"}`} />
                        {site.enabled ? "Active" : "Disabled"}
                      </span>
                    </div>

                    {/* Routers */}
                    <div className="col-span-2 min-w-0 lg:col-span-1 lg:col-start-3 lg:row-start-1">
                      {label("Routers")}
                      {siteRouters.length === 0 ? (
                        <span className="text-xs text-faint">None yet</span>
                      ) : (
                        <span className="inline-flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                          <b className="tabular-nums text-ink">
                            {onlineRouters}/{siteRouters.length} online
                          </b>
                          <span className="truncate text-muted">
                            {siteRouters
                              .slice(0, 2)
                              .map((r) => r.name.split(" (")[0])
                              .join(", ")}
                            {siteRouters.length > 2 ? ` +${siteRouters.length - 2}` : ""}
                          </span>
                        </span>
                      )}
                    </div>

                    {/* Agents */}
                    <div className="lg:col-start-4 lg:row-start-1">
                      {label("Agents")}
                      <span className="text-xs font-semibold tabular-nums text-ink-2">{siteAgents.length}</span>
                    </div>

                    {/* Access points */}
                    <div className="lg:col-start-5 lg:row-start-1">
                      {label("Access points")}
                      <span className="text-xs font-semibold tabular-nums text-ink-2">{siteAps.length}</span>
                    </div>

                    {/* Wi-Fi name */}
                    <div className="col-span-2 min-w-0 lg:col-span-1 lg:col-start-6 lg:row-start-1">
                      {label("Wi-Fi name")}
                      <span className="truncate text-xs text-ink-2">
                        {site.ssidMode === "siteWide" && site.siteWideSsid ? site.siteWideSsid : "Per router"}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>

      {addOpen && <AddSiteModal onClose={() => setAddOpen(false)} />}
    </section>
  );
}
