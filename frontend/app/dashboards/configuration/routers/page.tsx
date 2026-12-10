"use client";

import { useEffect, useState, type FormEvent, type MouseEvent } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ChevronRight, Plus, Search, MoreVertical, RotateCcw, Trash2, X } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { BackLink } from "@/components/dashboard/shared/BackLink";
import { RouterActionsMenu } from "@/components/dashboard/routers/RouterActionsMenu";
import { ConnectionBadge } from "@/components/dashboard/routers/ConnectionBadge";
import { useRouterControl } from "@/components/dashboard/routers/useRouterControl";
import { isRouterLiveOnline, routerLiveStatus } from "@/components/dashboard/routers/routerLiveStatus";
import { useRouterSetups } from "@/components/dashboard/routers/useRouterSetups";
import { Spinner } from "@/components/dashboard/shared/LoadingIndicators";
import { routerModel, routerModelLabel } from "@/components/dashboard/routers/routerModel";
import { RUIJIE_KINDS } from "@/components/dashboard/data/dashboard-data";

type Vendor = "MikroTik" | "Ruijie" | "Ubiquiti" | "TP-Link";
const VENDORS: { id: Vendor; logo: string; wide?: boolean; blurb: string; ready: boolean }[] = [
  { id: "MikroTik", logo: "/brands/mikrotik.svg", blurb: "RouterOS: hAP, hEX, RB and CCR routers", ready: true },
  { id: "Ruijie", logo: "/brands/ruijie.svg", wide: true, blurb: "Reyee gateways, routers and access points", ready: true },
  { id: "Ubiquiti", logo: "/brands/ubiquiti.svg", blurb: "UniFi and EdgeRouter", ready: false },
  { id: "TP-Link", logo: "/brands/tplink.svg", blurb: "Omada gateways", ready: false },
];

type SetupProgress = { fetched: boolean; done: boolean; routerIp: string | null };

type StatusFilter = "All" | "Online" | "Offline" | "Pending" | "Error";

export default function RoutersPage() {
  const navigate = useRouter();
  const {
    routers,
    routerEnabled,
    showToast,
    addBusinessLocation,
    toggleRemoteAccess,
    openRouterAction,
    openRouterActions,
    closeAllActionMenus,
  } = useDashboard();
  const { control } = useRouterControl();

  const [statusFilter, setStatusFilter] = useState<StatusFilter>("All");
  const [query, setQuery] = useState("");
  const [addSiteOpen, setAddSiteOpen] = useState(false);
  const [siteName, setSiteName] = useState("");
  const [subdomain, setSubdomain] = useState("");
  const [deviceChooserOpen, setDeviceChooserOpen] = useState(false);
  const [menuRect, setMenuRect] = useState<DOMRect | null>(null);

  // Setups started but not finished: listed as Pending until the router reports back.
  const { setups, removeSetup } = useRouterSetups();
  const [progress, setProgress] = useState<Record<string, SetupProgress>>({});
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);
  const linkedTokens = new Set(routers.map((r) => r.provisioningToken).filter(Boolean));
  const openSetups = setups.filter((s) => !linkedTokens.has(s.token) && !progress[s.token]?.done);
  const setupTokens = openSetups.map((s) => s.token).join("|");

  // A finished setup has a router row now: drop it from the list.
  useEffect(() => {
    for (const s of setups) if (linkedTokens.has(s.token)) removeSetup(s.token);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setups, routers]);

  // Ask the server how far each unfinished setup got (did the router download the script?).
  useEffect(() => {
    if (!setupTokens) return;
    let alive = true;
    const check = async () => {
      const entries = await Promise.all(
        setupTokens.split("|").map(async (token) => {
          try {
            const response = await fetch(`/api/provision/${token}/status`, { cache: "no-store" });
            if (!response.ok) return null;
            return [token, (await response.json()) as SetupProgress] as const;
          } catch {
            return null;
          }
        }),
      );
      if (!alive) return;
      setProgress((current) => {
        const next = { ...current };
        for (const entry of entries) if (entry) next[entry[0]] = entry[1];
        return next;
      });
    };
    const first = window.setTimeout(() => void check(), 0);
    const timer = window.setInterval(() => {
      if (!document.hidden) void check();
    }, 5000);
    return () => {
      alive = false;
      window.clearTimeout(first);
      window.clearInterval(timer);
    };
  }, [setupTokens]);

  const onlineCount = routers.filter((r) => isRouterLiveOnline(r, control[r.ip], routerEnabled)).length;
  const offlineCount = routers.length - onlineCount;
  const pendingCount = routers.filter((r) => r.provisioningStatus === "Pending").length + openSetups.length;
  const showSetups = (statusFilter === "All" || statusFilter === "Pending") && !query;
  const errorCount = routers.filter((r) => !!r.lastError).length;

  const visibleRouters = routers.filter((router) => {
    const isOnline = isRouterLiveOnline(router, control[router.ip], routerEnabled);
    const matchesStatus =
      statusFilter === "All" ||
      (statusFilter === "Online" && isOnline) ||
      (statusFilter === "Offline" && !isOnline) ||
      (statusFilter === "Pending" && router.provisioningStatus === "Pending") ||
      (statusFilter === "Error" && !!router.lastError);
    const matchesQuery = !query || router.name.toLowerCase().includes(query.toLowerCase());
    return matchesStatus && matchesQuery;
  });

  function handleCreateSite(event: FormEvent) {
    event.preventDefault();
    if (!siteName.trim() || !subdomain.trim()) return;
    const site = addBusinessLocation(siteName.trim());
    showToast(`Site "${site.name}" created at ${subdomain}.hotspotpro.com.`);
    setAddSiteOpen(false);
    setSiteName("");
    setSubdomain("");
    // Open the new site straight away so a router can be added to it.
    navigate.push(`/dashboards/configuration/sites/${encodeURIComponent(site.id)}?new=1`);
  }

  function handleOpenMenu(ip: string, event: React.MouseEvent<HTMLElement>) {
    setMenuRect((event.currentTarget as HTMLElement).getBoundingClientRect());
    openRouterActions(ip);
  }

  function handleChooseDevice(kind: Vendor) {
    if (kind === "Ruijie") {
      setDeviceChooserOpen(false);
      navigate.push("/dashboards/configuration/routers/ruijie");
      return;
    }
    if (kind !== "MikroTik") {
      showToast(`${kind} support is coming soon. MikroTik and Ruijie gateways work today.`);
      return;
    }
    setDeviceChooserOpen(false);
    navigate.push("/dashboards/configuration/routers/create");
  }

  return (
    <section className="w-full">
      <BackLink />
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="mb-1 text-3xl font-bold tracking-tight md:text-4xl">Routers</h2>
          <p className="max-w-2xl text-sm text-muted md:text-base">
            {routers.length} router{routers.length === 1 ? "" : "s"} on your account · {onlineCount} online, {offlineCount} offline.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setAddSiteOpen(true)}
            className="inline-flex items-center gap-2 rounded-xl border border-line bg-surface px-4 py-2.5 text-sm font-semibold text-ink-2 hover:bg-surface"
          >
            <Plus size={16} />
            Add New Site
          </button>
          <button
            type="button"
            onClick={() => setDeviceChooserOpen(true)}
            className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-on-primary hover:bg-primary-hover"
          >
            <Plus size={16} />
            Add Router
          </button>
        </div>
      </div>

      <article className="overflow-hidden rounded-2xl border border-line bg-surface shadow-[0_8px_24px_rgba(26,26,26,0.06)]">
        <div className="flex flex-wrap items-center gap-3 border-b border-line px-5 py-4">
          <div className="flex gap-1.5">
            {(["All", "Online", "Offline", "Pending", "Error"] as StatusFilter[]).map((status) => (
              <button
                type="button"
                key={status}
                onClick={() => setStatusFilter(status)}
                className={`rounded-lg px-3 py-2 text-xs font-semibold transition ${
                  statusFilter === status
                    ? "bg-soft text-ink"
                    : "text-muted hover:bg-surface"
                }`}
              >
                {status}
                <span className="ml-1.5 opacity-70">
                  {status === "All"
                    ? routers.length
                    : status === "Online"
                      ? onlineCount
                      : status === "Offline"
                        ? offlineCount
                        : status === "Pending"
                          ? pendingCount
                          : errorCount}
                </span>
              </button>
            ))}
          </div>

          <div className="relative ml-auto">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search routers..."
              className="h-10 w-60 rounded-lg border border-line bg-surface pl-8 pr-3 text-sm outline-none focus:border-focus"
            />
          </div>
        </div>

        <div>
          <table className="w-full table-fixed text-left text-sm">
            <thead className="bg-surface text-xs text-muted">
              <tr>
                <th className="px-4 py-4 font-semibold">Router</th>
                <th className="hidden px-4 py-4 font-semibold sm:table-cell">Provisioning</th>
                <th className="hidden px-4 py-4 font-semibold md:table-cell">CPU</th>
                <th className="hidden px-4 py-4 font-semibold md:table-cell">Memory</th>
                <th className="px-4 py-4 font-semibold">Status</th>
                <th className="hidden px-4 py-4 font-semibold lg:table-cell">Connection</th>
                <th className="hidden px-4 py-4 font-semibold xl:table-cell">Remote Access</th>
                <th className="hidden px-4 py-4 font-semibold xl:table-cell">WinBox Address</th>
                <th className="px-4 py-4 text-center font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody>
              {showSetups &&
                openSetups.map((setup) => {
                  const p = progress[setup.token];
                  const where = p?.fetched
                    ? "The router started the setup but did not finish."
                    : "The setup command has not reached the router yet.";
                  return (
                    <tr key={setup.token} data-testid="pending-setup" className="border-t border-line-soft bg-amber-50/40">
                      <td className="px-4 py-4" colSpan={4}>
                        <span className="font-semibold text-ink">{setup.form.name}</span>
                        <span className="ml-2 rounded-full bg-soft px-2 py-0.5 text-[10px] font-bold text-ink-2">{setup.vendor}</span>
                        <p className="mt-0.5 text-xs text-amber-800">
                          {where} Started {new Date(setup.startedAtMs).toLocaleString()}.
                        </p>
                      </td>
                      <td className="px-4 py-4">
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-800">
                          <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                          Pending
                        </span>
                      </td>
                      <td className="px-4 py-4 text-right" colSpan={4}>
                        {confirmRemove === setup.token ? (
                          <span className="inline-flex flex-wrap items-center justify-end gap-2">
                            <span className="text-xs text-ink-2">Remove this unfinished setup?</span>
                            <button
                              type="button"
                              onClick={() => {
                                removeSetup(setup.token);
                                setConfirmRemove(null);
                              }}
                              className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
                            >
                              Remove
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmRemove(null)}
                              className="rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink-2"
                            >
                              Cancel
                            </button>
                          </span>
                        ) : (
                          <span className="inline-flex flex-wrap items-center justify-end gap-2">
                            <Link
                              href={`/dashboards/configuration/routers/create?resume=${encodeURIComponent(setup.token)}`}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-xs font-bold text-on-primary hover:bg-primary-hover"
                            >
                              <RotateCcw size={13} />
                              Try again
                            </Link>
                            <button
                              type="button"
                              onClick={() => setConfirmRemove(setup.token)}
                              aria-label={`Remove unfinished setup ${setup.form.name}`}
                              className="rounded-lg border border-line p-2 text-ink-2 hover:bg-soft"
                            >
                              <Trash2 size={14} />
                            </button>
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              {visibleRouters.length === 0 && !(showSetups && openSetups.length > 0) && (
                <tr>
                  <td colSpan={9} className="px-5 py-10 text-center text-faint">
                    {routers.length === 0
                      ? "No router is connected yet. When the setup command finishes on the router, it shows up here as connected."
                      : "No routers match this filter."}
                  </td>
                </tr>
              )}
              {visibleRouters.map((router) => {
                const live = routerLiveStatus(router, control[router.ip], routerEnabled);
                const isOnline = live === "Online";
                const detailHref = `/dashboards/configuration/routers/${router.ip}`;

                return (
                  <tr
                    key={router.ip}
                    onClick={() => navigate.push(detailHref)}
                    className="cursor-pointer border-t border-line-soft hover:bg-surface"
                  >
                    <td className="px-4 py-4">
                      <span className="truncate font-semibold text-ink">{router.name}</span>
                      <p data-testid="router-model" className="mt-0.5 truncate text-xs text-muted">
                        {router.vendor === "Ruijie"
                          ? `${RUIJIE_KINDS[router.ruijieKind ?? "gateway"].short}${router.serialNumber ? ` · SN ${router.serialNumber}` : ""}`
                          : routerModel(router) ? routerModelLabel(router) : "MikroTik · model shows after the first check-in"}
                      </p>
                      <ConnectionBadge router={router} control={control[router.ip]} />
                      {router.lastError && (
                        <p className="mt-0.5 truncate text-xs text-red-600">{router.lastError}</p>
                      )}
                    </td>
                    <td className="hidden px-4 py-4 sm:table-cell">
                      <span
                        className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                          router.provisioningStatus === "Provisioned"
                            ? "bg-soft text-ink"
                            : router.provisioningStatus === "Pending"
                              ? "bg-soft text-ink"
                              : "bg-slate-200 text-slate-700"
                        }`}
                      >
                        {router.provisioningStatus}
                      </span>
                    </td>
                    <td className="hidden px-4 py-4 font-semibold text-ink md:table-cell">{router.cpu}%</td>
                    <td className="hidden px-4 py-4 font-semibold text-ink md:table-cell">{router.memory}%</td>
                    <td className="px-4 py-4">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
                          isOnline ? "bg-soft text-ink" : "bg-red-100 text-red-700"
                        }`}
                      >
                        <span className={`h-1.5 w-1.5 rounded-full ${isOnline ? "bg-primary" : "bg-red-500"}`} />
                        {live}
                      </span>
                    </td>
                    <td className="hidden px-4 py-4 lg:table-cell">
                      <span className="inline-flex items-center gap-1 rounded-full bg-soft px-2.5 py-1 text-xs font-bold text-ink">
                        ✨ {router.connectionMode}
                      </span>
                    </td>
                    <td className="hidden px-4 py-4 xl:table-cell" onClick={(event) => event.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => toggleRemoteAccess(router.ip)}
                        aria-pressed={router.remoteAccessEnabled}
                        className={`inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-xs font-bold shadow-sm transition ${
                          router.remoteAccessEnabled
                            ? "bg-primary text-on-primary hover:bg-primary-hover"
                            : "bg-slate-300 text-slate-700 hover:bg-slate-400"
                        }`}
                      >
                        <span
                          className={`flex h-4 w-8 items-center rounded-full p-0.5 transition ${
                            router.remoteAccessEnabled ? "justify-end bg-primary" : "justify-start bg-surface"
                          }`}
                        >
                          <span className="h-3 w-3 rounded-full bg-surface shadow" />
                        </span>
                        {router.remoteAccessEnabled ? "ON" : "OFF"}
                      </button>
                    </td>
                    <td className="hidden truncate px-4 py-4 font-mono text-xs text-ink xl:table-cell">
                      {router.remoteAccessEnabled ? (
                        router.winboxAddress && !String(router.winboxAddress).startsWith("192.168.216.") ? (
                          router.winboxAddress
                        ) : (
                          <span className="inline-flex items-center gap-1.5 font-sans">
                            <Spinner size={13} /> assigning…
                          </span>
                        )
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-4 py-4 text-center" onClick={(event) => event.stopPropagation()}>
                      <button
                        type="button"
                        onClick={(event) => handleOpenMenu(router.ip, event)}
                        className="rounded-lg border border-line p-2 text-ink-2 hover:bg-soft"
                        aria-label="Router actions"
                      >
                        <MoreVertical size={16} />
                      </button>

                      {openRouterAction === router.ip && (
                        <RouterActionsMenu
                          router={router}
                          anchorRect={menuRect}
                          onClose={closeAllActionMenus}
                        />
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="border-t border-line px-5 py-3 text-sm text-muted">
          Showing {visibleRouters.length} result{visibleRouters.length === 1 ? "" : "s"}
        </div>
      </article>

      {deviceChooserOpen &&
        createPortal(
          <div className="fixed inset-0 z-[500] flex items-center justify-center bg-slate-950/50 p-4">
            <button type="button" aria-label="Close" className="absolute inset-0" onClick={() => setDeviceChooserOpen(false)} />
            <div data-testid="vendor-chooser" className="relative z-10 w-full max-w-lg overflow-hidden rounded-2xl bg-surface shadow-2xl">
              <div className="flex items-start justify-between gap-4 border-b border-line-soft px-6 py-5">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-faint">Add a router · Step 1 of 2</p>
                  <h3 className="mt-1 text-lg font-bold text-ink">Choose your router brand</h3>
                  <p className="text-sm text-muted">We&apos;ll show the setup steps for that brand next.</p>
                </div>
                <button type="button" aria-label="Close" onClick={() => setDeviceChooserOpen(false)} className="rounded-lg p-1.5 text-muted hover:bg-soft">
                  <X size={18} />
                </button>
              </div>

              <div className="space-y-2 p-4">
                {VENDORS.filter((v) => v.ready).map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    data-testid={`vendor-${v.id}`}
                    onClick={() => handleChooseDevice(v.id)}
                    className="group flex w-full items-center gap-4 rounded-xl border border-line bg-surface p-3 text-left transition hover:border-focus hover:shadow-md"
                  >
                    <span className="flex h-14 w-20 shrink-0 items-center justify-center rounded-lg border border-line-soft bg-white p-2">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={v.logo} alt={`${v.id} logo`} className={v.wide ? "h-6 w-auto" : "h-9 w-9"} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-bold text-ink">{v.id}</span>
                      <span className="block text-xs text-muted">{v.blurb}</span>
                    </span>
                    <ChevronRight size={18} className="shrink-0 text-faint transition group-hover:translate-x-0.5 group-hover:text-ink" />
                  </button>
                ))}
              </div>

              <div className="border-t border-line-soft bg-soft/50 px-6 py-4">
                <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-faint">Coming soon</p>
                <div className="flex flex-wrap gap-2">
                  {VENDORS.filter((v) => !v.ready).map((v) => (
                    <span key={v.id} aria-disabled className="inline-flex items-center gap-2 rounded-lg border border-dashed border-line bg-surface px-3 py-1.5 text-xs font-semibold text-muted">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={v.logo} alt="" className="h-4 w-4 opacity-60 grayscale" />
                      {v.id}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>,
          document.body,
        )}

      {addSiteOpen &&
        createPortal(
          <div className="fixed inset-0 z-[500] flex items-center justify-center bg-slate-950/50 p-4">
            <button type="button" aria-label="Close" className="absolute inset-0" onClick={() => setAddSiteOpen(false)} />
            <div className="relative z-10 w-full max-w-md rounded-2xl bg-surface p-6 shadow-2xl">
              <div className="mb-4 flex items-center justify-between">
                <h3 className="text-lg font-bold text-ink">Add New Site</h3>
                <button type="button" onClick={() => setAddSiteOpen(false)} className="rounded-lg p-1.5 text-muted hover:bg-surface">
                  <X size={18} />
                </button>
              </div>
              <p className="mb-4 text-sm text-muted">
                Create another hotspot site under your account, then add a
                router there.
              </p>
              <form onSubmit={handleCreateSite} data-testid="add-site-form" className="space-y-4">
                <label className="block">
                  <span className="mb-2 block text-sm font-semibold text-ink-2">
                    Site Name <span className="text-red-500">*</span>
                  </span>
                  <input
                    required
                    value={siteName}
                    onChange={(event) => setSiteName(event.target.value)}
                    placeholder="e.g., FastNet Kasubi"
                    className="h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-focus"
                  />
                </label>
                <label className="block">
                  <span className="mb-2 block text-sm font-semibold text-ink-2">
                    Subdomain <span className="text-red-500">*</span>
                  </span>
                  <div className="flex overflow-hidden rounded-xl border border-line focus-within:border-focus">
                    <input
                      required
                      value={subdomain}
                      onChange={(event) => setSubdomain(event.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-"))}
                      placeholder="e.g., fastnet-kasubi"
                      className="h-11 w-full px-3 text-sm outline-none"
                    />
                    <span className="flex items-center bg-surface px-3 text-xs font-semibold text-muted">
                      .hotspotpro.com
                    </span>
                  </div>
                </label>
                <div className="flex gap-3">
                  <button type="submit" className="rounded-xl bg-primary px-5 py-3 text-sm font-bold text-on-primary hover:bg-primary-hover">
                    Create Site
                  </button>
                  <button type="button" onClick={() => setAddSiteOpen(false)} className="rounded-xl border border-line bg-surface px-5 py-3 text-sm font-bold text-ink-2 hover:bg-surface">
                    Cancel
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body,
        )}
    </section>
  );
}
