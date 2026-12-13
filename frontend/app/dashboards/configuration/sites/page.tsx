"use client";

// Configuration → Sites: one card per site (shop / business location) with its routers, agents and access points.

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Building2, Plus, Router as RouterIcon, Search, Users, Wifi } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { BackLink } from "@/components/dashboard/shared/BackLink";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { AddSiteModal } from "@/components/dashboard/sites/AddSiteModal";

export default function SitesPage() {
  const { businessLocations, routers, agents, accessPoints } = useDashboard();
  const [addOpen, setAddOpen] = useState(false);
  const [query, setQuery] = useState("");

  const q = query.trim().toLowerCase();
  const visible = businessLocations.filter((site) => !q || site.name.toLowerCase().includes(q));
  const unassigned = routers.filter((r) => !r.siteId || !businessLocations.some((s) => s.id === r.siteId)).length;

  return (
    <section className="w-full">
      <BackLink />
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

      {businessLocations.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <span className="text-sm text-muted">
            <b className="text-ink">{businessLocations.length}</b> site{businessLocations.length === 1 ? "" : "s"}
            {unassigned > 0 && (
              <>
                {" "}
                · <b className="text-ink">{unassigned}</b> router{unassigned === 1 ? "" : "s"} not on a site
              </>
            )}
          </span>
          <label className="ml-auto flex h-9 items-center gap-2 rounded-lg border border-line bg-surface px-2.5 text-sm">
            <Search size={14} className="text-faint" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search sites"
              className="w-40 bg-transparent outline-none placeholder:text-faint"
            />
          </label>
        </div>
      )}

      {visible.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line bg-surface px-5 py-14 text-center" data-testid="sites-empty">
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
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" data-testid="sites-grid">
          {visible.map((site) => {
            const siteRouters = routers.filter((r) => r.siteId === site.id);
            const siteRouterIps = siteRouters.map((r) => r.ip);
            const onlineRouters = siteRouters.filter((r) => r.status === "Online").length;
            const siteAgents = agents.filter((a) => a.routerIp && siteRouterIps.includes(a.routerIp));
            const siteAps = accessPoints.filter((ap) => ap.siteId === site.id || (ap.routerIp && siteRouterIps.includes(ap.routerIp)));
            const stats = [
              { label: "Routers", value: siteRouters.length ? `${onlineRouters}/${siteRouters.length} on` : "0", icon: RouterIcon },
              { label: "Agents", value: String(siteAgents.length), icon: Users },
              { label: "Access pts", value: String(siteAps.length), icon: Wifi },
            ];
            return (
              <Link
                key={site.id}
                href={`/dashboards/configuration/sites/${site.id}`}
                data-testid="site-card"
                className="group flex flex-col rounded-2xl border border-line bg-surface p-4 transition hover:border-line-strong hover:shadow-sm"
              >
                <div className="flex items-start gap-3">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-soft text-ink-2">
                    <Building2 size={18} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-bold text-ink">{site.name}</p>
                    <p className="text-xs text-faint">Since {site.createdAt}</p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${
                      site.enabled ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-600"
                    }`}
                  >
                    {site.enabled ? "Active" : "Disabled"}
                  </span>
                </div>

                <dl className="mt-3 grid grid-cols-3 gap-2">
                  {stats.map((stat) => {
                    const Icon = stat.icon;
                    return (
                      <div key={stat.label} className="rounded-lg bg-soft/60 px-2 py-2">
                        <dt className="flex items-center gap-1 text-[10px] font-semibold text-muted">
                          <Icon size={10} />
                          {stat.label}
                        </dt>
                        <dd className="mt-0.5 text-sm font-bold text-ink">{stat.value}</dd>
                      </div>
                    );
                  })}
                </dl>

                {siteRouters.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {siteRouters.slice(0, 4).map((r) => (
                      <span key={r.ip} className="inline-flex items-center gap-1 rounded-full border border-line px-2 py-0.5 text-[11px] text-ink-2">
                        <span className={`h-1.5 w-1.5 rounded-full ${r.status === "Online" ? "bg-emerald-500" : "bg-slate-400"}`} />
                        {r.name.split(" (")[0]}
                      </span>
                    ))}
                    {siteRouters.length > 4 && <span className="text-[11px] text-faint">+{siteRouters.length - 4} more</span>}
                  </div>
                )}

                <span className="mt-auto flex items-center justify-end gap-1 pt-3 text-xs font-semibold text-ink-2 group-hover:text-ink">
                  Open site <ArrowRight size={13} />
                </span>
              </Link>
            );
          })}
        </div>
      )}

      {addOpen && <AddSiteModal onClose={() => setAddOpen(false)} />}
    </section>
  );
}
