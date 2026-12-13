"use client";

// One site: header with its actions, a tabbed list (routers, agents, packages, access points) and its settings on the side.

import { localizeAmountString } from "@/components/dashboard/shared/currency";
import { use, useEffect, useState } from "react";
import Link from "next/link";
import { Building2, ChevronRight, Package as PackageIcon, Plus, Power, Router as RouterIcon, Settings2, Users, Wifi } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { NotFoundCard } from "@/components/dashboard/shared/ActionPageLayout";
import { BackLink } from "@/components/dashboard/shared/BackLink";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { AddSiteModal } from "@/components/dashboard/sites/AddSiteModal";
import { packageLimitText } from "@/components/dashboard/packages/duration";

type Tab = "routers" | "agents" | "packages" | "aps";

function Row({ href, title, sub, badge, tone }: { href: string; title: string; sub: string; badge?: string; tone?: "good" | "muted" | "info" }) {
  const toneClass = tone === "good" ? "bg-emerald-50 text-emerald-700" : tone === "info" ? "bg-soft text-ink-2" : "bg-slate-100 text-slate-600";
  return (
    <Link href={href} className="flex items-center gap-3 px-4 py-3 text-sm transition hover:bg-soft/50" data-testid="site-row">
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold text-ink">{title}</p>
        <p className="truncate text-xs text-muted">{sub}</p>
      </div>
      {badge && <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${toneClass}`}>{badge}</span>}
      <ChevronRight size={15} className="shrink-0 text-faint" />
    </Link>
  );
}

export default function SiteDetailPage({ params }: { params: Promise<{ siteId: string }> }) {
  const { siteId } = use(params);
  const { businessLocations, routers, agents, packages, accessPoints, updateBusinessLocationSsid, toggleSiteEnabled } = useDashboard();
  const [addSiteOpen, setAddSiteOpen] = useState(false);
  const [tab, setTab] = useState<Tab>("routers");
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

  const tabs: { key: Tab; label: string; count: number; icon: typeof RouterIcon }[] = [
    { key: "routers", label: "Routers", count: siteRouters.length, icon: RouterIcon },
    { key: "agents", label: "Agents", count: siteAgents.length, icon: Users },
    { key: "packages", label: "Packages", count: sitePackages.length, icon: PackageIcon },
    { key: "aps", label: "Access points", count: siteAps.length, icon: Wifi },
  ];

  const empty = (text: string, link?: { href: string; label: string }) => (
    <div className="px-4 py-12 text-center text-sm text-muted">
      {text}
      {link && (
        <>
          {" "}
          <Link href={link.href} className="font-semibold text-ink underline">
            {link.label}
          </Link>
        </>
      )}
    </div>
  );

  return (
    <section className="w-full">
      <BackLink fallbackHref="/dashboards/configuration/sites" />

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

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        {/* What's on this site */}
        <article className="overflow-hidden rounded-2xl border border-line bg-surface" data-testid="site-lists">
          <div className="flex gap-1 overflow-x-auto overflow-y-hidden border-b border-line px-2 pt-2" role="tablist">
            {tabs.map((t) => {
              const Icon = t.icon;
              const active = tab === t.key;
              return (
                <button
                  key={t.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-testid={`site-tab-${t.key}`}
                  onClick={() => setTab(t.key)}
                  className={`-mb-px inline-flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2.5 text-sm font-semibold transition ${
                    active ? "border-focus text-ink" : "border-transparent text-muted hover:text-ink"
                  }`}
                >
                  <Icon size={14} />
                  {t.label}
                  <span className="rounded-full bg-soft px-1.5 text-xs tabular-nums text-ink-2">{t.count}</span>
                </button>
              );
            })}
          </div>

          <div className="divide-y divide-line-soft">
            {tab === "routers" &&
              (siteRouters.length === 0
                ? empty("No routers on this site yet.", { href: addRouterHref, label: "Add a router" })
                : siteRouters.map((router) => (
                    <Row
                      key={router.ip}
                      href={`/dashboards/configuration/routers/${router.ip}`}
                      title={router.name.split(" (")[0]}
                      sub={router.ip}
                      badge={router.status}
                      tone={router.status === "Online" ? "good" : "muted"}
                    />
                  )))}
            {tab === "agents" &&
              (siteAgents.length === 0
                ? empty("No agents are linked to a router on this site yet.", { href: "/dashboards/agents", label: "Go to Agents" })
                : siteAgents.map((agent) => (
                    <Row
                      key={agent.id}
                      href={`/dashboards/agents/${agent.id}`}
                      title={agent.name}
                      sub={`${agent.role} · ${routerName(agent.routerIp)}`}
                      badge={agent.status}
                      tone={agent.status === "Active" ? "good" : "muted"}
                    />
                  )))}
            {tab === "packages" &&
              (sitePackages.length === 0
                ? empty("No packages are sold on this site yet.", { href: "/dashboards/packages/create", label: "Create a package" })
                : sitePackages.map((pkg) => (
                    <Row
                      key={pkg.id}
                      href={`/dashboards/packages/${pkg.id}`}
                      title={pkg.name}
                      sub={`${localizeAmountString(pkg.price)} · ${packageLimitText(pkg)}`}
                      badge={pkg.applyToAllSites ? "Universal" : undefined}
                      tone="info"
                    />
                  )))}
            {tab === "aps" &&
              (siteAps.length === 0
                ? empty("No access points on this site yet.", { href: "/dashboards/configuration/access-points/create", label: "Add one" })
                : siteAps.map((ap) => (
                    <Row
                      key={ap.id}
                      href={`/dashboards/configuration/access-points/${ap.id}`}
                      title={ap.name}
                      sub={`${ap.ipAddress || "No IP"} · ${ap.routerIp ? routerName(ap.routerIp) : "Standalone"}`}
                      badge={ap.status}
                      tone={ap.status === "Online" ? "good" : "muted"}
                    />
                  )))}
          </div>
        </article>

        {/* Settings */}
        <article className="h-fit rounded-2xl border border-line bg-surface" data-testid="site-settings">
          <header className="flex items-center gap-2 border-b border-line px-4 py-3">
            <Settings2 size={15} className="text-ink-2" />
            <h2 className="text-sm font-bold text-ink">Site settings</h2>
            <InfoTip label="About site settings">
              These apply to this site and every router on it. New site-wide settings will show up here as they are added.
            </InfoTip>
          </header>

          <div className="divide-y divide-line-soft">
            <div className="flex items-center gap-3 px-4 py-3.5">
              <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg ${enabled ? "bg-emerald-50 text-emerald-600" : "bg-red-50 text-red-600"}`}>
                <Power size={16} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1.5 text-sm font-bold text-ink">
                  Site on
                  <InfoTip label="About turning a site off">
                    Turning a site off disables it and every router under it. Turn it back on to bring them back.
                  </InfoTip>
                </p>
                <p className="text-xs text-muted">{enabled ? "Site and its routers are active" : "Site and its routers are off"}</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={enabled}
                aria-label="Site on"
                data-testid="site-enabled"
                onClick={() => toggleSiteEnabled(site.id)}
                className={`relative h-6 w-11 shrink-0 rounded-full transition ${enabled ? "bg-emerald-500" : "bg-line-strong"}`}
              >
                <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-surface shadow transition-all ${enabled ? "left-[22px]" : "left-0.5"}`} />
              </button>
            </div>

            <div className="px-4 py-3.5">
              <p className="mb-2 flex items-center gap-1.5 text-sm font-bold text-ink">
                <Wifi size={14} className="text-ink-2" />
                Wi-Fi name
                <InfoTip label="About the Wi-Fi name">
                  Per router: each router keeps its own Wi-Fi name. One name: every router on this site broadcasts the same Wi-Fi
                  name, so customers see one network.
                </InfoTip>
              </p>
              <div className="grid grid-cols-2 gap-1 rounded-xl bg-soft p-1" role="radiogroup" aria-label="Wi-Fi name">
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
                    className={`rounded-lg px-3 py-2 text-xs font-semibold transition ${
                      site.ssidMode === mode ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {site.ssidMode === "siteWide" && (
                <label className="mt-3 block">
                  <span className="mb-1 block text-xs font-semibold text-ink-2">Shared Wi-Fi name</span>
                  <input
                    value={site.siteWideSsid}
                    data-testid="site-ssid-input"
                    onChange={(event) => updateBusinessLocationSsid(site.id, { siteWideSsid: event.target.value })}
                    placeholder={site.name}
                    className="h-10 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm outline-none focus:border-focus"
                  />
                  <span className="mt-1 block text-[11px] text-faint">
                    Used by all {siteRouters.length} router{siteRouters.length === 1 ? "" : "s"} here.
                  </span>
                </label>
              )}
            </div>
          </div>
        </article>
      </div>

      {addSiteOpen && <AddSiteModal onClose={() => setAddSiteOpen(false)} />}
    </section>
  );
}
