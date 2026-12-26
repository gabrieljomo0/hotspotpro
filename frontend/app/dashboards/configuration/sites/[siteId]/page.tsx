"use client";

// One site: header with its actions, a settings row, then one full-width row each for routers, agents, packages and access points.

import { localizeAmountString } from "@/components/dashboard/shared/currency";
import { use, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Building2, Package as PackageIcon, Plus, Power, Router as RouterIcon, Trash2, Users, Wifi } from "lucide-react";

import { apLive } from "@/components/dashboard/accesspoints/apLive";
import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { NotFoundCard } from "@/components/dashboard/shared/ActionPageLayout";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { confirmThen } from "@/components/dashboard/shared/askConfirm";
import { AddSiteModal } from "@/components/dashboard/sites/AddSiteModal";
import { useDeleteSite } from "@/components/dashboard/sites/useDeleteSite";
import { SiteBlockingRouters } from "@/components/dashboard/settings/SiteBlockingPanel";
import { packageLimitText } from "@/components/dashboard/packages/duration";
import { RowList, StatusText } from "@/components/dashboard/shared/RowList";

export default function SiteDetailPage({ params }: { params: Promise<{ siteId: string }> }) {
  const { siteId } = use(params);
  const { businessLocations, routers, agents, packages, accessPoints, updateBusinessLocationSsid, toggleSiteEnabled, cloudGateways } = useDashboard();
  // Access points can belong to a router or a virtual gateway.
  const devices = [...routers, ...cloudGateways];
  const navigate = useRouter();
  const deleteSite = useDeleteSite();
  const [addSiteOpen, setAddSiteOpen] = useState(false);
  // "?new=1" is set right after the site is created (read after load so the page stays a plain client page).
  const [justCreated, setJustCreated] = useState(false);
  useEffect(() => {
    setJustCreated(new URLSearchParams(window.location.search).get("new") === "1");
  }, []);

  const site = businessLocations.find((s) => s.id === siteId);
  if (!site) {
    return <NotFoundCard message="This site may have been removed." backHref="/dashboards/configuration/sites" />;
  }

  const enabled = site.enabled;
  const siteRouters = routers.filter((r) => r.siteId === site.id);
  const siteRouterIps = siteRouters.map((r) => r.ip);
  const onlineRouters = siteRouters.filter((r) => r.status === "Online").length;
  const siteAgents = agents.filter((a) => a.routerIp && siteRouterIps.includes(a.routerIp));
  const sitePackages = packages.filter(
    (p) => p.applyToAllSites || p.applySiteId === site.id || p.routerIps.some((ip) => siteRouterIps.includes(ip)),
  );
  const siteAps = accessPoints.filter((ap) => ap.siteId === site.id || (ap.routerIp && siteRouterIps.includes(ap.routerIp)));
  const addRouterHref = `/dashboards/configuration/routers/create?site=${encodeURIComponent(site.id)}`;
  const routerName = (ip?: string | null) => routers.find((r) => r.ip === ip)?.name.split(" (")[0] ?? "—";

  return (
    <section className="w-full">

      {justCreated && (
        <div data-testid="new-site-banner" className="mb-4 flex flex-wrap items-center gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/60 px-4 py-3">
          <p className="text-sm font-semibold text-ink">&ldquo;{site.name}&rdquo; is ready. Add its first router now, or later.</p>
          <Link
            href={addRouterHref}
            data-testid="new-site-add-router"
            className="ml-auto inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-xs font-bold text-on-primary hover:bg-primary-hover"
          >
            <Plus size={14} />
            Add a router
          </Link>
        </div>
      )}

      {/* Header */}
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-soft text-ink-2">
          <Building2 size={22} />
        </span>
        <div className="min-w-0">
          <h1 className="flex items-center gap-2 text-2xl font-black tracking-tight text-ink md:text-3xl">
            <span className="truncate">{site.name}</span>
            <InfoTip label="About this site">
              Everything under this site: its routers, the agents linked to them, the packages sold here and its access points.
              It is still the same HotspotPro account and billing as your other sites.
            </InfoTip>
          </h1>
          <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted">
            <span className={`inline-flex items-center gap-1 font-bold ${enabled ? "text-emerald-700" : "text-red-600"}`}>
              <span className={`h-1.5 w-1.5 rounded-full ${enabled ? "bg-emerald-500" : "bg-red-500"}`} />
              {enabled ? "Active" : "Disabled"}
            </span>
            <span>·</span>
            <span>
              {onlineRouters}/{siteRouters.length} routers online
            </span>
            <span>·</span>
            <span>Since {site.createdAt}</span>
          </p>
        </div>
        <div className="ml-auto flex flex-wrap gap-2">
          <button
            type="button"
            data-testid="site-delete"
            onClick={() => void deleteSite(site.id).then((gone) => { if (gone) navigate.push("/dashboards/configuration/sites"); })}
            className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm font-semibold text-red-600 hover:bg-soft"
          >
            <Trash2 size={15} />
            Delete site
          </button>
          <button
            type="button"
            onClick={() => setAddSiteOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm font-semibold text-ink-2 hover:bg-soft"
          >
            <Plus size={15} />
            New site
          </button>
          <Link
            href={addRouterHref}
            data-testid="site-add-router"
            className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-on-primary hover:bg-primary-hover"
          >
            <Plus size={15} />
            Add Router
          </Link>
        </div>
      </div>

      {/* Settings, in one row */}
      <section className="mb-4 flex flex-wrap items-center gap-x-6 gap-y-3 rounded-2xl border border-line bg-surface px-4 py-3" data-testid="site-settings">
        <div className="flex items-center gap-2.5">
          <span className="flex items-center gap-1 text-xs font-semibold text-muted">
            <Power size={13} />
            Status
            <InfoTip label="About the site status">
              Disabled turns off this site and every router on it. Set it back to Active to bring them back.
            </InfoTip>
          </span>
          <div className="flex gap-1 rounded-xl bg-soft p-1" role="radiogroup" aria-label="Site status">
            {(
              [
                [true, "Active"],
                [false, "Disabled"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={label}
                type="button"
                role="radio"
                aria-checked={enabled === value}
                data-testid={`site-status-${label.toLowerCase()}`}
                onClick={() => {
                  if (enabled === value) return;
                  if (value) toggleSiteEnabled(site.id);
                  else confirmThen(`Turn off ${site.name}? Every router on this site stops: customers get no login page and no internet until you set it back to Active.`, "Turn it off", () => toggleSiteEnabled(site.id));
                }}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  enabled === value
                    ? value
                      ? "bg-emerald-600 text-white"
                      : "bg-red-600 text-white"
                    : "text-muted hover:text-ink"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <span className="flex items-center gap-1 text-xs font-semibold text-muted">
            <Wifi size={13} />
            Wi-Fi name
            <InfoTip label="About the Wi-Fi name">
              Per router: each router keeps its own Wi-Fi name. One name: every router on this site broadcasts the same name, so
              customers see one network.
            </InfoTip>
          </span>
          <div className="flex gap-1 rounded-xl bg-soft p-1" role="radiogroup" aria-label="Wi-Fi name">
            {(
              [
                ["perRouter", "Per router"],
                ["siteWide", "One name"],
              ] as const
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                role="radio"
                aria-checked={site.ssidMode === mode}
                data-testid={`site-ssid-${mode}`}
                onClick={() => updateBusinessLocationSsid(site.id, { ssidMode: mode })}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  site.ssidMode === mode ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          {site.ssidMode === "siteWide" && (
            <input
              value={site.siteWideSsid}
              data-testid="site-ssid-input"
              aria-label="Shared Wi-Fi name"
              title={`Used by all ${siteRouters.length} router${siteRouters.length === 1 ? "" : "s"} here`}
              onChange={(event) => updateBusinessLocationSsid(site.id, { siteWideSsid: event.target.value })}
              placeholder={site.name}
              className="h-9 w-48 rounded-lg border border-line-strong bg-surface px-3 text-sm outline-none focus:border-focus"
            />
          )}
        </div>
      </section>

      {/* Everything on this site: one list each, one line per item */}
      <div className="space-y-4">
        <RowList
          icon={RouterIcon}
          title="Routers"
          testId="site-routers"
          info="The routers at this site. Open one for its settings, users and sales."
          action={{ href: addRouterHref, label: "Add router" }}
          columns={["Router", "Address", "Model", "Status"]}
          template="lg:grid-cols-[minmax(0,2fr)_minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)_auto]"
          empty="No routers on this site yet."
          rows={siteRouters.map((router) => ({
            key: router.ip,
            href: `/dashboards/configuration/routers/${router.ip}`,
            cells: [
              <span key="n" className="font-semibold text-ink">{router.name.split(" (")[0]}</span>,
              <span key="ip" className="font-mono text-xs text-ink-2">{router.ip}</span>,
              <span key="m" className="text-xs text-ink-2">{router.vendor ?? "MikroTik"}</span>,
              <StatusText key="s" label={router.status} good={router.status === "Online"} />,
            ],
          }))}
        />

        <SiteBlockingRouters siteId={site.id} />

        <RowList
          icon={Users}
          title="Agents"
          testId="site-agents"
          info="Agents linked to a router on this site. Link an agent to a router on the Agents page."
          action={{ href: "/dashboards/agents", label: "Agents" }}
          columns={["Agent", "Role", "Router", "Status"]}
          template="lg:grid-cols-[minmax(0,2fr)_minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)_auto]"
          empty="No agents are linked to a router on this site yet."
          rows={siteAgents.map((agent) => ({
            key: agent.id,
            href: `/dashboards/agents/${agent.id}`,
            cells: [
              <span key="n" className="font-semibold text-ink">{agent.name}</span>,
              <span key="r" className="text-xs text-ink-2">{agent.role}</span>,
              <span key="rt" className="text-xs text-ink-2">{routerName(agent.routerIp)}</span>,
              <StatusText key="s" label={agent.status} good={agent.status === "Active"} />,
            ],
          }))}
        />

        <RowList
          icon={PackageIcon}
          title="Packages"
          testId="site-packages"
          info="Packages customers can buy at this site: Universal ones plus those set to this site or its routers."
          action={{ href: "/dashboards/packages/create", label: "New package" }}
          columns={["Package", "Gives", "Price", "Where"]}
          template="lg:grid-cols-[minmax(0,2fr)_minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)_auto]"
          empty="No packages are sold on this site yet."
          rows={sitePackages.map((pkg) => ({
            key: pkg.id,
            href: `/dashboards/packages/${pkg.id}`,
            cells: [
              <span key="n" className="font-semibold text-ink">{pkg.name}</span>,
              <span key="g" className="text-xs text-ink-2">{packageLimitText(pkg)}</span>,
              <span key="p" className="font-bold tabular-nums text-ink">{localizeAmountString(pkg.price)}</span>,
              <span key="w" className="text-xs text-ink-2">{pkg.applyToAllSites ? "Universal" : "This site"}</span>,
            ],
          }))}
        />

        <RowList
          icon={Wifi}
          title="Access points"
          testId="site-aps"
          info="Access points set to this site or linked to one of its routers."
          action={{ href: "/dashboards/configuration/access-points/create", label: "Add access point" }}
          columns={["Access point", "Address", "Router", "Status"]}
          template="lg:grid-cols-[minmax(0,2fr)_minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)_auto]"
          empty="No access points on this site yet."
          rows={siteAps.map((ap) => ({
            key: ap.id,
            href: `/dashboards/configuration/access-points/${ap.id}/edit`,
            cells: [
              <span key="n" className="font-semibold text-ink">{ap.name}</span>,
              <span key="ip" className="font-mono text-xs text-ink-2">{ap.ipAddress || "—"}</span>,
              <span key="r" className="text-xs text-ink-2">{ap.routerIp ? routerName(ap.routerIp) : "Standalone"}</span>,
              <StatusText key="s" label={(apLive(ap, devices).state === "on" ? "Online" : apLive(ap, devices).state === "off" ? "Offline" : "Not checked")} good={apLive(ap, devices).state === "on"} />,
            ],
          }))}
        />
      </div>

      {addSiteOpen && <AddSiteModal onClose={() => setAddSiteOpen(false)} />}
    </section>
  );
}
