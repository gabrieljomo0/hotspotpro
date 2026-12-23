"use client";

import { dateTimeText } from "@/lib/dates";
import { useEffect, useState, type FormEvent, type MouseEvent } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Archive, ArchiveRestore, ChevronRight, LayoutGrid, List, Plus, RadioTower, Rows3, Search, MoreVertical, RotateCcw, Settings2, Trash2, X } from "lucide-react";
import { neighborsOf } from "@/components/dashboard/routers/detail/DetectedAccessPoints";
import { MainHotspotSettings } from "@/components/dashboard/settings/MainHotspotSettings";

import { InfoTip } from "@/components/dashboard/shared/InfoTip";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { RouterActionsMenu } from "@/components/dashboard/routers/RouterActionsMenu";
import { ConnectionBadge } from "@/components/dashboard/routers/ConnectionBadge";
import { HealthTag, StatusLight } from "@/components/dashboard/routers/StatusLight";
import { HEALTH_COLOR, routerHealth } from "@/components/dashboard/routers/deviceHealth";
import { RouterPicture } from "@/components/dashboard/routers/RouterPicture";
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

type StatusFilter = "All" | "Online" | "Offline" | "Pending" | "Error" | "Archived";

/** A router not in use (no check-in) for this long moves to Archived by itself. */
const ARCHIVE_AFTER_MS = 30 * 24 * 60 * 60 * 1000;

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
    updateRouterDetails,
    removeRouters,
    accessPoints,
  } = useDashboard();
  const { control, loaded: controlLoaded } = useRouterControl();
  // Clock for the archive rule (kept in state so render stays pure).
  const [nowMs, setNowMs] = useState(0);
  useEffect(() => {
    const tick = () => setNowMs(Date.now());
    tick();
    const id = window.setInterval(tick, 60_000);
    return () => window.clearInterval(id);
  }, []);
  /** Last time the router was in use: its last check-in, an Unarchive, or when it was set up. */
  function lastUsedMs(r: (typeof routers)[number]) {
    return Math.max(
      Date.parse(control[r.ip]?.lastCheckInAt ?? "") || 0,
      Date.parse(r.unarchivedAt ?? "") || 0,
      Date.parse(r.provisionedAt ?? "") || 0,
    );
  }
  function isArchived(r: (typeof routers)[number]) {
    if (!controlLoaded || !nowMs) return false;
    // Online right now (also Ruijie, which reports through its own cloud) is always in use.
    if (isRouterLiveOnline(r, control[r.ip], routerEnabled)) return false;
    const last = lastUsedMs(r);
    return last > 0 && nowMs - last > ARCHIVE_AFTER_MS;
  }
  function unarchive(r: (typeof routers)[number]) {
    updateRouterDetails(r.ip, { unarchivedAt: new Date().toISOString() });
    showToast(`${r.name} is back in Active routers.`);
  }

  const [statusFilter, setStatusFilter] = useState<StatusFilter>("All");
  // "Settings for all routers" (voucher codes, devices & sessions, PPPoE sign-up, tethering). ?settings=1 opens it.
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsStart, setSettingsStart] = useState<"loyalty" | "cleanup" | "agents" | undefined>(undefined);
  useEffect(() => {
    const t = window.setTimeout(() => {
      const want = new URLSearchParams(window.location.search).get("settings");
      if (want === "loyalty" || want === "cleanup" || want === "agents") setSettingsStart(want);
      if (want) setSettingsOpen(true);
    }, 0);
    return () => window.clearTimeout(t);
  }, []);
  const [query, setQuery] = useState("");
  // How the router list is laid out; each browser keeps its own choice.
  const [view, setView] = useState<RouterView>("rows");
  useEffect(() => {
    const saved = localStorage.getItem(VIEW_KEY);
    if (saved !== "cards" && saved !== "compact") return;
    const t = setTimeout(() => setView(saved), 0);
    return () => clearTimeout(t);
  }, []);
  const pickView = (v: RouterView) => {
    setView(v);
    localStorage.setItem(VIEW_KEY, v);
  };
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

  // Active = setup finished (Provisioned). Anything not finished is Pending; only finished routers archive.
  const isSetUp = (r: (typeof routers)[number]) => r.provisioningStatus === "Provisioned";
  const pendingRouters = routers.filter((r) => !isSetUp(r));
  const activeRouters = routers.filter((r) => isSetUp(r) && !isArchived(r));
  const archivedRouters = routers.filter((r) => isSetUp(r) && isArchived(r));
  const onlineCount = activeRouters.filter((r) => isRouterLiveOnline(r, control[r.ip], routerEnabled)).length;
  const offlineCount = activeRouters.length - onlineCount;
  const pendingCount = pendingRouters.length + openSetups.length;
  const showSetups = statusFilter === "Pending" && !query;

  // Pending list: tick one or more (or all) and delete them together.
  // Keys: "s:<token>" for an unfinished setup, "r:<ip>" for a router added but not finished.
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [confirmBulk, setConfirmBulk] = useState(false);
  const pendingKeys = [
    ...(showSetups ? openSetups.map((s) => `s:${s.token}`) : []),
    ...pendingRouters.filter((r) => !query || r.name.toLowerCase().includes(query.toLowerCase())).map((r) => `r:${r.ip}`),
  ];
  const pickedHere = pendingKeys.filter((k) => picked.has(k));
  const allPicked = pendingKeys.length > 0 && pickedHere.length === pendingKeys.length;
  const togglePick = (key: string) =>
    setPicked((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  function deletePicked() {
    const tokens = pickedHere.filter((k) => k.startsWith("s:")).map((k) => k.slice(2));
    const ips = pickedHere.filter((k) => k.startsWith("r:")).map((k) => k.slice(2));
    tokens.forEach((t) => removeSetup(t));
    if (ips.length) removeRouters(ips);
    const n = tokens.length + ips.length;
    showToast(ips.length ? `${n} pending router${n === 1 ? "" : "s"} removed. Routers go to the Trash for 7 days.` : `Deleted ${n} pending router${n === 1 ? "" : "s"}.`);
    setPicked(new Set());
    setConfirmBulk(false);
  }
  const pickBox = (key: string, label: string) => (
    <input
      type="checkbox"
      checked={picked.has(key)}
      onChange={() => togglePick(key)}
      onClick={(event) => event.stopPropagation()}
      aria-label={`Select ${label}`}
      data-testid="pending-pick"
      className="h-4 w-4 shrink-0 cursor-pointer accent-[var(--hp-primary)]"
    />
  );
  const errorCount = activeRouters.filter((r) => !!r.lastError).length;

  const visibleRouters = (statusFilter === "Archived" ? archivedRouters : statusFilter === "Pending" ? pendingRouters : activeRouters).filter((router) => {
    const isOnline = isRouterLiveOnline(router, control[router.ip], routerEnabled);
    const matchesStatus =
      statusFilter === "All" ||
      statusFilter === "Archived" ||
      statusFilter === "Pending" ||
      (statusFilter === "Online" && isOnline) ||
      (statusFilter === "Offline" && !isOnline) ||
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
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="mb-1 text-3xl font-bold tracking-tight md:text-4xl">Routers</h2>
          <p className="max-w-2xl text-sm text-muted md:text-base">
            {activeRouters.length} active router{activeRouters.length === 1 ? "" : "s"} · {onlineCount} online, {offlineCount} offline{pendingCount ? ` · ${pendingCount} pending` : ""}.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            data-testid="all-router-settings"
            aria-expanded={settingsOpen}
            onClick={() => setSettingsOpen((v) => !v)}
            className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-semibold ${settingsOpen ? "border-focus bg-soft text-ink" : "border-line bg-surface text-ink-2"}`}
          >
            <Settings2 size={16} />
            Settings for all routers
          </button>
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

      {settingsOpen && (
        <div className="mb-6">
          <MainHotspotSettings
            key={settingsStart ?? "first"}
            start={settingsStart}
            only={["vouchers", "devices", "agents", "pppoe", "tethering", "loyalty", "cleanup"]}
            title="Settings for all routers"
            about="Rules shared by every router and site: voucher codes, devices and sessions, agents (portal and reselling), PPPoE sign-up, tethering, loyalty and voucher cleanup. An agent can have their own portal and reselling rules on their page. They add to each router's own settings and never replace them. Settings marked Live reach every router on its next check-in (about 10 seconds)."
          />
        </div>
      )}

      {/* Status summary: each tile is also the filter */}
      <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6" data-testid="router-filters">
        {(
          [
            ["All", activeRouters.length, "bg-ink-2"],
            ["Online", onlineCount, "bg-emerald-500"],
            ["Offline", offlineCount, "bg-red-500"],
            ["Pending", pendingCount, "bg-amber-500"],
            ["Error", errorCount, "bg-rose-600"],
            ["Archived", archivedRouters.length, "bg-line-strong"],
          ] as Array<[StatusFilter, number, string]>
        ).map(([status, count, dot]) => (
          <button
            type="button"
            key={status}
            onClick={() => setStatusFilter(status)}
            aria-pressed={statusFilter === status}
            className={`rounded-xl border px-4 py-3 text-left transition ${status === "All" ? "col-span-2 sm:col-span-1" : ""} ${
              statusFilter === status ? "border-focus bg-surface shadow-sm ring-1 ring-focus" : "border-line bg-surface hover:border-line-strong"
            }`}
          >
            <span className="flex items-center gap-1.5 text-xs font-semibold text-muted">
              <span className={`h-2 w-2 rounded-full ${dot}`} />
              {status === "All" ? "Active routers" : status}
            </span>
            <span className="mt-0.5 block text-2xl font-black tabular-nums text-ink">{count}</span>
          </button>
        ))}
      </div>

      <article className="overflow-hidden rounded-2xl border border-line bg-surface" data-testid="router-list">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line-soft px-5 py-3">
          {/* All routers | Pending switch (Online / Offline / Error come from the tiles above) */}
          <div className="inline-flex rounded-xl bg-soft p-1" role="tablist" data-testid="router-list-tabs">
            {(
              [
                ["All", statusFilter === "Online" || statusFilter === "Offline" || statusFilter === "Error" ? `${statusFilter} routers` : "Active routers", statusFilter === "All" || statusFilter === "Pending" || statusFilter === "Archived" ? activeRouters.length : visibleRouters.length],
                ["Pending", "Pending", pendingCount],
                ["Archived", "Archived", archivedRouters.length],
              ] as Array<[StatusFilter, string, number]>
            ).map(([id, label, count]) => {
              const active = id === "Pending" || id === "Archived" ? statusFilter === id : statusFilter !== "Pending" && statusFilter !== "Archived";
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-testid={`list-tab-${id.toLowerCase()}`}
                  onClick={() => setStatusFilter(id !== "All" ? id : active ? statusFilter : "All")}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-bold transition ${active ? "bg-surface text-ink shadow" : "text-muted hover:text-ink"}`}
                >
                  {id === "Pending" && <span className="h-2 w-2 rounded-full" style={{ background: "#f59e0b" }} />}
                  {id === "Archived" && <Archive size={13} />}
                  {label}
                  <span className={`rounded-full px-1.5 text-xs ${active ? "bg-soft text-ink-2" : "text-faint"}`}>{count}</span>
                </button>
              );
            })}
          </div>
          <div className="flex w-full items-center gap-2 sm:w-auto">
          <div className="inline-flex shrink-0 rounded-lg border border-line-strong bg-surface p-0.5" role="group" aria-label="Router list layout" data-testid="router-view">
            {([
              { id: "rows", label: "Rows", icon: Rows3 },
              { id: "cards", label: "Cards", icon: LayoutGrid },
              { id: "compact", label: "Compact", icon: List },
            ] as const).map((v) => (
              <button
                key={v.id}
                type="button"
                title={v.label}
                aria-label={v.label}
                aria-pressed={view === v.id}
                data-testid={`router-view-${v.id}`}
                onClick={() => pickView(v.id)}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-xs font-semibold ${view === v.id ? "bg-primary text-on-primary" : "text-ink-2 hover:bg-soft"}`}
              >
                <v.icon size={14} /> <span className="hidden xl:inline">{v.label}</span>
              </button>
            ))}
          </div>
          <div className="relative w-full sm:w-64">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search routers…"
              className="h-9 w-full rounded-lg border border-line-strong bg-surface pl-8 pr-3 text-sm outline-none focus:border-focus"
            />
          </div>
          </div>
        </div>

        {/* Column labels (wide screens only) */}
        <div className={`hidden grid-cols-[minmax(0,2fr)_110px_minmax(0,1.3fr)_116px_minmax(0,1.2fr)_auto] gap-4 border-b border-line-soft bg-soft/40 px-5 py-2 text-[11px] font-bold uppercase tracking-wide text-faint ${view === "rows" ? "lg:grid" : ""}`}>
          <span>Router</span>
          <span>Provisioning</span>
          <span>Load</span>
          <span className="whitespace-nowrap">Remote access</span>
          <span className="whitespace-nowrap">WinBox address</span>
          <span className="w-[120px] text-right">Actions</span>
        </div>

        {statusFilter === "Pending" && pendingKeys.length > 0 && (
          <div data-testid="pending-bulk" className="flex flex-wrap items-center gap-3 border-b border-line-soft bg-soft/40 px-5 py-2.5 text-sm">
            <label className="inline-flex cursor-pointer items-center gap-2 font-semibold text-ink-2">
              <input
                type="checkbox"
                checked={allPicked}
                ref={(el) => { if (el) el.indeterminate = pickedHere.length > 0 && !allPicked; }}
                onChange={() => { setPicked(allPicked ? new Set() : new Set(pendingKeys)); setConfirmBulk(false); }}
                data-testid="pending-pick-all"
                className="h-4 w-4 cursor-pointer accent-[var(--hp-primary)]"
              />
              Select all ({pendingKeys.length})
            </label>
            {pickedHere.length > 0 && (confirmBulk ? (
              <span className="ml-auto inline-flex flex-wrap items-center gap-2">
                <span className="text-xs text-ink-2">Delete {pickedHere.length} pending router{pickedHere.length === 1 ? "" : "s"}? This cannot be undone.</span>
                <button type="button" onClick={deletePicked} data-testid="pending-delete-confirm" className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700">Delete</button>
                <button type="button" onClick={() => setConfirmBulk(false)} className="rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink-2">Cancel</button>
              </span>
            ) : (
              <button type="button" onClick={() => setConfirmBulk(true)} data-testid="pending-delete" className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-surface px-3 py-1.5 text-xs font-bold text-red-600 hover:bg-red-50">
                <Trash2 size={13} /> Delete selected ({pickedHere.length})
              </button>
            ))}
          </div>
        )}

        <ul className="divide-y divide-line-soft">
          {statusFilter === "Archived" && (
            <li data-testid="archived-heading" className="flex items-center gap-1.5 bg-soft/40 px-5 py-2 text-xs text-muted">
              Routers not in use for a month move here by themselves.
              <InfoTip label="About archived routers">
                A router that has not checked in for 30 days is archived. Press Unarchive to bring it back to Active routers. If an archived router checks in again, it goes back to Active by itself.
              </InfoTip>
            </li>
          )}
          {showSetups && openSetups.length > 0 && (
            <li data-testid="pending-heading" className="flex items-center gap-2 bg-soft/40 px-5 py-2 text-[11px] font-bold uppercase tracking-wide text-faint">
              <span className="h-2 w-2 rounded-full" style={{ background: "#f59e0b" }} />
              Not saved yet: adding was started but not finished
              <span className="ml-auto normal-case tracking-normal">{openSetups.length}</span>
            </li>
          )}
          {showSetups &&
            openSetups.map((setup) => {
              const p = progress[setup.token];
              const where =
                setup.stage === "details"
                  ? setup.vendor === "Ruijie"
                    ? "Details were started but the device was never saved."
                    : "Details were started but the setup command was never opened."
                  : p?.fetched
                    ? "The router started the setup but did not finish."
                    : "The setup command has not reached the router yet.";
              return (
                <li key={setup.token} data-testid="pending-setup" className="flex flex-wrap items-center gap-4 bg-amber-50/50 px-5 py-4">
                  {pickBox(`s:${setup.token}`, setup.form.name)}
                  <VendorLogo vendor={setup.vendor} />
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-ink">{setup.form.name}</span>
                      <KindTag kind="setup" />
                      <StatusPill label={setup.stage === "details" ? "Not finished" : "Setting up"} tone="amber" />
                    </p>
                    <p className="mt-0.5 text-xs text-amber-800">
                      {where} Started {dateTimeText(setup.startedAtMs)}.
                    </p>
                  </div>
                  {confirmRemove === setup.token ? (
                    <span className="inline-flex flex-wrap items-center gap-2">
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
                      <button type="button" onClick={() => setConfirmRemove(null)} className="rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink-2">
                        Cancel
                      </button>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-2">
                      <Link
                        href={`/dashboards/configuration/routers/${setup.vendor === "Ruijie" ? "ruijie" : "create"}?resume=${encodeURIComponent(setup.token)}`}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-xs font-bold text-on-primary hover:bg-primary-hover"
                      >
                        <RotateCcw size={13} />
                        {setup.stage === "details" ? "Continue" : "Try again"}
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
                </li>
              );
            })}

          {visibleRouters.length === 0 && !(showSetups && openSetups.length > 0) && (
            <li className="px-5 py-12 text-center text-sm text-faint">
              {statusFilter === "Archived"
                ? "No archived routers. A router that is not used for a month moves here."
                : statusFilter === "Pending"
                ? "No pending routers. A router you start adding but do not finish waits here, so you can continue later."
                : routers.length === 0
                ? "No router is connected yet. When the setup command finishes on the router, it shows up here as connected."
                : "No routers match this filter."}
            </li>
          )}

          {statusFilter === "Pending" && visibleRouters.length > 0 && (
            <li data-testid="pending-routers-heading" className="flex items-center gap-2 bg-soft/40 px-5 py-2 text-[11px] font-bold uppercase tracking-wide text-faint">
              <span className="h-2 w-2 rounded-full" style={{ background: "#2563eb" }} />
              Saved router: setup on the router not finished
              <span className="ml-auto normal-case tracking-normal">{visibleRouters.length}</span>
            </li>
          )}
          {(() => {
            // One router's pieces, laid out three ways (Rows / Cards / Compact, picked above the list).
            const parts = (router: (typeof visibleRouters)[number]) => {
              const live = routerLiveStatus(router, control[router.ip], routerEnabled);
              const isOnline = live === "Online";
              const detailHref = `/dashboards/configuration/routers/${router.ip}`;
              const winbox =
                router.winboxAddress && !String(router.winboxAddress).startsWith("192.168.216.") ? String(router.winboxAddress) : null;
              // One light for the router: green working, yellow needs attention, red problem, grey off.
              const health = routerHealth(router, live, accessPoints, routers);
              const statusPill = (
                <HealthTag
                  testId="router-health"
                  level={health.level}
                  label={health.level === "good" ? "Online" : live === "Disabled" ? "Disabled" : health.label}
                  reasons={health.reasons}
                />
              );
              const attention =
                health.level === "warning" || health.level === "problem" ? (
                  <p data-testid="router-attention" title={health.reasons.join("\n")} className="mt-0.5 truncate text-xs font-semibold" style={{ color: health.level === "warning" ? "#b45309" : HEALTH_COLOR.problem }}>
                    {health.reasons[0]}
                    {health.reasons.length > 1 ? ` (+${health.reasons.length - 1} more)` : ""}
                  </p>
                ) : null;
              const model = (
                <>
                  {router.vendor === "Ruijie"
                    ? `${RUIJIE_KINDS[router.ruijieKind ?? "gateway"].short}${router.serialNumber ? ` · SN ${router.serialNumber}` : ""}`
                    : routerModel(router) ? routerModelLabel(router) : "MikroTik · model shows after the first check-in"}
                  <span className="text-faint"> · {router.connectionMode}</span>
                </>
              );
              const provisioning = (
                <StatusPill
                  label={router.provisioningStatus}
                  tone={router.provisioningStatus === "Provisioned" ? "green" : router.provisioningStatus === "Pending" ? "amber" : "grey"}
                />
              );
              const actions = (
                <div className="flex items-center justify-end gap-1.5" onClick={(event) => event.stopPropagation()}>
                  {isArchived(router) ? (
                    <button
                      type="button"
                      data-testid="unarchive-router"
                      onClick={() => unarchive(router)}
                      className="inline-flex items-center gap-1 rounded-lg bg-primary px-3 py-1.5 text-xs font-bold text-on-primary hover:bg-primary-hover"
                    >
                      <ArchiveRestore size={13} /> Unarchive
                    </button>
                  ) : (
                    <Link
                      href={detailHref}
                      className="hidden items-center gap-1 rounded-lg border border-line-strong px-3 py-1.5 text-xs font-semibold text-ink-2 hover:bg-soft sm:inline-flex"
                    >
                      Open <ChevronRight size={13} />
                    </Link>
                  )}
                  <button
                    type="button"
                    onClick={(event) => handleOpenMenu(router.ip, event)}
                    className="rounded-lg border border-line-strong p-1.5 text-ink-2 hover:bg-soft"
                    aria-label="Router actions"
                  >
                    <MoreVertical size={15} />
                  </button>
                  {openRouterAction === router.ip && <RouterActionsMenu router={router} anchorRect={menuRect} onClose={closeAllActionMenus} />}
                </div>
              );
              const remoteSwitch = (
                <div className="flex items-center gap-2" onClick={(event) => event.stopPropagation()}>
                  <button
                    type="button"
                    role="switch"
                    onClick={() => toggleRemoteAccess(router.ip)}
                    aria-checked={router.remoteAccessEnabled}
                    aria-label="Remote access"
                    className={`relative h-5 w-9 shrink-0 rounded-full transition ${router.remoteAccessEnabled ? "bg-primary" : "bg-line-strong"}`}
                  >
                    <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${router.remoteAccessEnabled ? "left-[18px]" : "left-0.5"}`} />
                  </button>
                  <span className="text-xs font-semibold text-ink-2">
                    <span className={view === "rows" ? "lg:hidden" : ""}>Remote access </span>
                    {router.remoteAccessEnabled ? "On" : "Off"}
                  </span>
                </div>
              );
              const winboxValue = !router.remoteAccessEnabled ? (
                <span className="text-faint">—</span>
              ) : winbox ? (
                <span className="truncate font-mono font-semibold text-ink" title={winbox}>{winbox}</span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-muted">
                  <Spinner size={12} /> assigning…
                </span>
              );
              const heard = neighborsOf(router);
              const apsOnline = heard.filter((n) => n.online).length;
              const apChip = heard.length > 0 && (
                <span
                  data-testid="router-ap-count"
                  title={`${apsOnline} access point${apsOnline === 1 ? "" : "s"} connected to this router${heard.length > apsOnline ? `, ${heard.length - apsOnline} offline` : ""}`}
                  className="inline-flex items-center gap-1 rounded-full bg-soft px-2 py-0.5 text-[11px] font-semibold text-ink-2"
                >
                  <RadioTower size={11} /> {apsOnline} AP{apsOnline === 1 ? "" : "s"}
                </span>
              );
              return { live, isOnline, detailHref, statusPill, attention, model, provisioning, actions, remoteSwitch, winboxValue, apChip };
            };

            if (view === "cards") {
              return visibleRouters.length === 0 ? null : (
                <li className="p-4" data-testid="router-cards">
                  <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                    {visibleRouters.map((router) => {
                      const x = parts(router);
                      return (
                        <div
                          key={router.ip}
                          data-testid="router-row"
                          onClick={() => navigate.push(x.detailHref)}
                          className="flex cursor-pointer flex-col gap-3 rounded-2xl border border-line bg-surface p-4 shadow-[0_8px_24px_rgba(26,26,26,0.06)] transition hover:bg-soft/40"
                        >
                          <div className="flex items-start gap-3">
                            {statusFilter === "Pending" && pickBox(`r:${router.ip}`, router.name)}
                            <RouterThumb router={router} />
                            <div className="min-w-0 flex-1">
                              <p className="truncate font-semibold text-ink">{router.name}</p>
                              <p data-testid="router-model" className="mt-0.5 truncate text-xs text-muted">{x.model}</p>
                            </div>
                            {x.actions}
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            {x.statusPill}
                            {x.provisioning}
                            {x.apChip}
                            <ConnectionBadge router={router} control={control[router.ip]} hideLost />
                          </div>
                          {x.attention}
                          <div className="grid grid-cols-2 gap-3">
                            <Meter label="CPU" value={router.cpu} muted={!x.isOnline} />
                            <Meter label="Memory" value={router.memory} muted={!x.isOnline} />
                          </div>
                          <div className="flex items-center justify-between gap-3 border-t border-line-soft pt-3">
                            {x.remoteSwitch}
                            <span className="min-w-0 text-right text-xs" data-testid="winbox-address">{x.winboxValue}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </li>
              );
            }

            if (view === "compact") {
              return visibleRouters.map((router) => {
                const x = parts(router);
                return (
                  <li
                    key={router.ip}
                    data-testid="router-row"
                    onClick={() => navigate.push(x.detailHref)}
                    className="flex cursor-pointer items-center gap-3 px-5 py-2 text-sm transition hover:bg-soft/50"
                  >
                    {statusFilter === "Pending" && pickBox(`r:${router.ip}`, router.name)}
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ background: x.isOnline ? "#16a34a" : x.live === "Disabled" ? "#9ca3af" : "#dc2626" }}
                      title={x.live}
                    />
                    <span className="min-w-0 flex-1 truncate">
                      <span className="font-semibold text-ink">{router.name}</span>
                      {x.apChip && <span className="ml-2">{x.apChip}</span>}
                      <span data-testid="router-model" className="ml-2 hidden text-xs text-muted md:inline">{x.model}</span>
                    </span>
                    <span className="hidden w-24 shrink-0 text-xs text-muted sm:inline">{router.provisioningStatus}</span>
                    <span className="hidden w-32 shrink-0 text-xs tabular-nums text-ink-2 lg:inline">
                      {x.isOnline ? `CPU ${Math.round(router.cpu)}% · RAM ${Math.round(router.memory)}%` : "—"}
                    </span>
                    <span className="hidden w-40 shrink-0 truncate text-xs lg:inline" data-testid="winbox-address">{x.winboxValue}</span>
                    {x.actions}
                  </li>
                );
              });
            }

            return visibleRouters.map((router) => {
              const x = parts(router);
              return (
                <li
                  key={router.ip}
                  data-testid="router-row"
                  onClick={() => navigate.push(x.detailHref)}
                  className="grid cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-3 px-5 py-4 transition hover:bg-soft/50 lg:grid-cols-[minmax(0,2fr)_110px_minmax(0,1.3fr)_116px_minmax(0,1.2fr)_auto]"
                >
                  {/* Router */}
                  <div className="flex min-w-0 items-center gap-3">
                    {statusFilter === "Pending" && pickBox(`r:${router.ip}`, router.name)}
                    <RouterThumb router={router} />
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-2">
                        <span className="truncate font-semibold text-ink">{router.name}</span>
                        {statusFilter === "Pending" && <KindTag kind="router" />}
                        {x.statusPill}
                        {x.apChip}
                        <ConnectionBadge router={router} control={control[router.ip]} hideLost />
                      </p>
                      <p data-testid="router-model" className="mt-0.5 truncate text-xs text-muted">{x.model}</p>
                      {x.attention}
                    </div>
                  </div>

                  {/* Actions (top-right on small screens, last column on wide) */}
                  <div className="col-start-2 row-start-1 lg:col-start-6 lg:w-[120px]">{x.actions}</div>

                  {/* Provisioning */}
                  <div className="col-span-2 flex items-center gap-2 text-xs lg:col-span-1 lg:col-start-2 lg:row-start-1">
                    <span className="text-muted lg:hidden">Provisioning</span>
                    {x.provisioning}
                  </div>

                  {/* Load */}
                  <div className="col-span-2 grid grid-cols-2 gap-3 lg:col-span-1 lg:col-start-3 lg:row-start-1">
                    <Meter label="CPU" value={router.cpu} muted={!x.isOnline} />
                    <Meter label="Memory" value={router.memory} muted={!x.isOnline} />
                  </div>

                  {/* Remote access */}
                  <div className="lg:col-start-4 lg:row-start-1">{x.remoteSwitch}</div>

                  {/* WinBox address */}
                  <div className="min-w-0 text-right text-xs lg:col-start-5 lg:row-start-1 lg:text-left" data-testid="winbox-address">
                    <span className="mr-1 text-muted lg:hidden">WinBox</span>
                    {x.winboxValue}
                  </div>
                </li>
              );
            });
          })()}
        </ul>
      </article>

      {deviceChooserOpen &&
        createPortal(
          <div className="fixed inset-0 z-[500] flex items-center justify-center bg-slate-950/50 p-4">
            <button type="button" aria-label="Close" className="absolute inset-0" onClick={() => setDeviceChooserOpen(false)} />
            <div data-testid="vendor-chooser" className="relative z-10 w-full max-w-md overflow-hidden rounded-2xl bg-surface shadow-2xl">
              <div className="flex items-center justify-between gap-4 px-6 pt-6">
                <div>
                  <span className="inline-flex rounded-full bg-soft px-2.5 py-0.5 text-[11px] font-bold text-ink-2">Step 1 of 2</span>
                  <h3 className="mt-2 text-xl font-bold text-ink">Choose your router brand</h3>
                </div>
                <button type="button" aria-label="Close" onClick={() => setDeviceChooserOpen(false)} className="self-start rounded-lg p-1.5 text-muted hover:bg-soft">
                  <X size={18} />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3 p-6">
                {VENDORS.filter((v) => v.ready).map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    data-testid={`vendor-${v.id}`}
                    onClick={() => handleChooseDevice(v.id)}
                    className="group flex flex-col items-center justify-center gap-3 rounded-2xl border-2 border-line bg-surface px-4 py-6 transition hover:-translate-y-0.5 hover:border-focus hover:shadow-lg focus-visible:border-focus focus-visible:outline-none"
                  >
                    <span className="flex h-16 w-full items-center justify-center">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={v.logo} alt="" className={v.wide ? "h-8 w-auto" : "h-14 w-14"} />
                    </span>
                    <span className="text-base font-bold text-ink">{v.id}</span>
                  </button>
                ))}
                {VENDORS.filter((v) => !v.ready).map((v) => (
                  <span
                    key={v.id}
                    aria-disabled
                    className="relative flex flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-line-soft bg-soft/40 px-4 py-6 opacity-70"
                  >
                    <span className="absolute right-2 top-2 rounded-full bg-soft px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-muted">Soon</span>
                    <span className="flex h-16 w-full items-center justify-center">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={v.logo} alt="" className="h-12 w-12 grayscale" />
                    </span>
                    <span className="text-base font-bold text-muted">{v.id}</span>
                  </span>
                ))}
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

const LOGO: Record<string, string> = { MikroTik: "/brands/mikrotik.svg", Ruijie: "/brands/ruijie.svg" };

type RouterView = "rows" | "cards" | "compact";
const VIEW_KEY = "hotspotpro:router-view";

function VendorLogo({ vendor }: { vendor: string }) {
  const src = LOGO[vendor] ?? LOGO.MikroTik;
  return (
    <span className="flex h-10 w-12 shrink-0 items-center justify-center rounded-lg border border-line-soft bg-white p-1.5" title={vendor}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={`${vendor} logo`} className={vendor === "Ruijie" ? "h-4 w-auto" : "h-6 w-6"} />
    </span>
  );
}

/** The router's picture, matched to the model it reports (or its own photo); the brand logo for Ruijie. */
function RouterThumb({ router }: { router: { ip: string; vendor?: string; hardwareModel?: string | null; photoDataUrl?: string | null; name?: string } }) {
  if (router.vendor === "Ruijie") return <VendorLogo vendor="Ruijie" />;
  return (
    <span data-testid="router-thumb" className="flex h-10 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-line-soft bg-white p-0.5" title={router.hardwareModel || "MikroTik"}>
      <RouterPicture router={router} />
    </span>
  );
}

/** Which kind of pending entry this is: a setup never saved, or a saved router whose setup did not finish. */
function KindTag({ kind }: { kind: "setup" | "router" }) {
  const setup = kind === "setup";
  return (
    <span
      data-testid={`pending-kind-${kind}`}
      title={setup ? "Adding was started but the router was never saved. Continue to finish it." : "The router is saved, but the setup command has not finished on it yet."}
      className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold"
      style={setup ? { borderColor: "#f59e0b", color: "#b45309" } : { borderColor: "#2563eb", color: "#1d4ed8" }}
    >
      <span className="h-1.5 w-1.5 rounded-full" style={{ background: setup ? "#f59e0b" : "#2563eb" }} />
      {setup ? "Not saved yet" : "Saved, not set up"}
    </span>
  );
}

function StatusPill({ label, tone, light }: { label: string; tone: "green" | "red" | "amber" | "grey"; light?: boolean }) {
  const cls = {
    green: "bg-emerald-50 text-emerald-700 ring-emerald-200",
    red: "bg-red-50 text-red-700 ring-red-200",
    amber: "bg-amber-50 text-amber-800 ring-amber-200",
    grey: "bg-soft text-muted ring-line",
  }[tone];
  const dot = { green: "bg-emerald-500", red: "bg-red-500", amber: "bg-amber-500", grey: "bg-faint" }[tone];
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${cls}`}>
      {light ? <StatusLight online={tone === "green"} size={7} /> : <span className={`h-1.5 w-1.5 rounded-full ${dot}`} />}
      {label}
    </span>
  );
}

function Meter({ label, value, muted }: { label: string; value: number; muted?: boolean }) {
  const v = Math.max(0, Math.min(100, Number(value) || 0));
  const bar = muted ? "bg-line-strong" : v >= 85 ? "bg-red-500" : v >= 60 ? "bg-amber-500" : "bg-emerald-500";
  return (
    <div className="min-w-0">
      <div className="flex items-baseline justify-between text-xs">
        <span className="text-muted">{label}</span>
        <span className="font-semibold tabular-nums text-ink">{v}%</span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-soft">
        <div className={`h-full rounded-full transition-[width,background-color] duration-700 ease-out ${bar}`} style={{ width: `${v}%` }} />
      </div>
    </div>
  );
}
