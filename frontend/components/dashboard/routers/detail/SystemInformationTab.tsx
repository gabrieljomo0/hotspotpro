"use client";

// Everything shown on a router's "System Information" tab: quick stats,
// status, connection health, WinBox access + uptime chart, a CPU/memory
// performance chart, device info, general info (with password reveal), and
// RADIUS config. It only needs the router itself and how many users are
// currently connected to it — everything else is computed from that.

import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { useEffect, useMemo, useState } from "react";
import { Eye, EyeOff, Copy, CheckCircle2, AlertTriangle } from "lucide-react";
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import type { RouterInfo } from "@/components/dashboard/data/dashboard-data";
import { useRouterControl } from "@/components/dashboard/routers/useRouterControl";
import { routerLiveStatus } from "@/components/dashboard/routers/routerLiveStatus";
import { DirtyApplyBar } from "@/components/dashboard/shared/DirtyApplyBar";
import { RouterOnOffBar } from "@/components/dashboard/routers/detail/RouterOnOffBar";
import { RouterLabelCard } from "@/components/dashboard/routers/detail/RouterLabelCard";
import { InlineSaveCancel } from "@/components/dashboard/shared/InlineSaveCancel";
import { MovingBar, Spinner } from "@/components/dashboard/shared/LoadingIndicators";
import { RouterPictureCard } from "@/components/dashboard/routers/RouterPicture";

const WARN_AT = 75;
const OVERLOAD_AT = 90;

function loginLabelFrom(dnsName?: string) {
  return (
    (dnsName || "")
      .toLowerCase()
      .replace(/[^a-z0-9.-]/g, "")
      .replace(/^\.+|\.+$/g, "")
      .replace(/\.{2,}/g, ".")
      .slice(0, 48) || "wifi"
  );
}

function uptimeSeries(hours: string[] | undefined, days: number) {
  const now = Date.now();
  return Array.from({ length: days }, (_, index) => {
    const day = new Date(now - (days - 1 - index) * 86400000).toISOString().slice(0, 10);
    const seen = (hours ?? []).filter((hour) => hour.startsWith(day)).length;
    return Math.min(100, Math.round((100 * seen) / 24));
  });
}

function UptimeLine({ hours, days, alert }: { hours?: string[]; days: number; alert?: boolean }) {
  if (!hours?.length) return null;
  const series = uptimeSeries(hours, days);
  const width = 140;
  const height = 28;
  const step = series.length > 1 ? width / (series.length - 1) : width;
  const points = series.map((value, index) => `${index * step},${height - (value / 100) * (height - 4) - 2}`).join(" ");
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="mt-3 h-7 w-full" aria-hidden>
      <polyline fill="none" stroke={alert ? "#dc2626" : "var(--hp-chart)"} strokeWidth="1.6" points={points} />
    </svg>
  );
}

export function SystemInformationTab({
  router,
  isEnabled,
  connectedUserCount,
}: {
  router: RouterInfo;
  isEnabled: boolean;
  connectedUserCount: number;
}) {
  const {
    showToast,
    updateRouterDetails,
    routerEnabled,
    toggleRemoteAccess,
  } = useDashboard();
  const [radiusOn, setRadiusOn] = useState(false);
  // Remote access switch: a draft until Save; Cancel puts it back.
  const [remoteDraft, setRemoteDraft] = useState<boolean | null>(null);
  const [radiusHost, setRadiusHost] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    fetch("/api/health")
      .then((r) => (r.ok ? r.json() : null))
      .then((body: { radius?: string; radiusHost?: string | null } | null) => {
        if (cancelled || !body) return;
        setRadiusOn(body.radius === "on");
        setRadiusHost(body.radiusHost || null);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);
  const { control } = useRouterControl(router.ip, 5000);
  const live = routerLiveStatus(router, control[router.ip], routerEnabled);
  const [showPassword, setShowPassword] = useState(false);
  // The RADIUS shared secret lives on the server; it is fetched (owner only) the first time someone asks to see it.
  const [radiusSecret, setRadiusSecret] = useState<string | null>(null);
  const [showSecret, setShowSecret] = useState(false);
  async function loadSecret() {
    try {
      const res = await fetch("/api/routers/ruijie-setup", { cache: "no-store", credentials: "same-origin" });
      if (!res.ok) throw new Error();
      const body = (await res.json()) as { radius?: { secret?: string } };
      const value = body.radius?.secret || null;
      setRadiusSecret(value);
      if (!value) showToast("No RADIUS secret has been set yet.");
      return value;
    } catch {
      showToast("Could not load the RADIUS secret.");
      return null;
    }
  }
  async function revealSecret() {
    if (showSecret) return setShowSecret(false);
    if (!radiusSecret && !(await loadSecret())) return;
    setShowSecret(true);
  }
  const [hotspotOn, setHotspotOn] = useState(router.hotspotEnabled);
  const [network, setNetwork] = useState(router.hotspotNetwork || "");
  const [gateway, setGateway] = useState(router.hotspotGatewayIp || "");
  const [dnsServers, setDnsServers] = useState(router.hotspotDnsServers || "8.8.8.8,8.8.4.4");
  const [loginLabel, setLoginLabel] = useState(loginLabelFrom(router.dnsName));
  const [savedHotspot, setSavedHotspot] = useState({
    hotspotOn: router.hotspotEnabled,
    network: router.hotspotNetwork || "",
    gateway: router.hotspotGatewayIp || "",
    dnsServers: router.hotspotDnsServers || "8.8.8.8,8.8.4.4",
    loginLabel: loginLabelFrom(router.dnsName),
  });
  const [applyingHotspot, setApplyingHotspot] = useState(false);
  const [freeWifiHours, setFreeWifiHours] = useState("0");
  const hotspotDirty = useMemo(() => {
    const label = loginLabelFrom(loginLabel);
    return (
      hotspotOn !== savedHotspot.hotspotOn ||
      network.trim() !== savedHotspot.network ||
      gateway.trim() !== savedHotspot.gateway ||
      dnsServers.trim() !== savedHotspot.dnsServers ||
      label !== savedHotspot.loginLabel
    );
  }, [hotspotOn, network, gateway, dnsServers, loginLabel, savedHotspot]);

  useEffect(() => {
    const next = {
      hotspotOn: router.hotspotEnabled,
      network: router.hotspotNetwork || "",
      gateway: router.hotspotGatewayIp || "",
      dnsServers: router.hotspotDnsServers || "8.8.8.8,8.8.4.4",
      loginLabel: loginLabelFrom(router.dnsName),
    };
    setHotspotOn(next.hotspotOn);
    setNetwork(next.network);
    setGateway(next.gateway);
    setDnsServers(next.dnsServers);
    setLoginLabel(next.loginLabel);
    setSavedHotspot(next);
  }, [router.ip, router.hotspotEnabled, router.hotspotNetwork, router.hotspotGatewayIp, router.hotspotDnsServers, router.dnsName]);

  // Both charts use "fake but consistent" data — see chartHelpers.ts for why.
  const perfData = Array.from({ length: 12 }, (_, i) => ({
    t: i,
    cpu: isEnabled ? router.cpu : 0,
    memory: isEnabled ? router.memory : 0,
  }));

  // Overload hint: above WARN_AT the router is getting strained, above
  // OVERLOAD_AT it is likely to slow down, drop users or restart.
  const peakCpu = Math.max(...perfData.map((d) => d.cpu));
  const peakMemory = Math.max(...perfData.map((d) => d.memory));
  const peak = Math.max(peakCpu, peakMemory);
  const level: "ok" | "warn" | "overload" = peak >= OVERLOAD_AT ? "overload" : peak >= WARN_AT ? "warn" : "ok";
  const strained = [peakCpu >= WARN_AT ? `CPU (peak ${peakCpu}%)` : "", peakMemory >= WARN_AT ? `memory (peak ${peakMemory}%)` : ""].filter(Boolean).join(" and ");
  const dotFor = (key: "cpu" | "memory") =>
    function PerfDot(props: { cx?: number; cy?: number; index?: number }) {
      const point = perfData[props.index ?? 0];
      if (!point || props.cx === undefined || props.cy === undefined || point[key] < WARN_AT) {
        return <g key={`${key}-${props.index}`} />;
      }
      return (
        <circle key={`${key}-${props.index}`} cx={props.cx} cy={props.cy} r={4} fill={point[key] >= OVERLOAD_AT ? "var(--hp-chart)" : "var(--hp-chart)"} stroke="var(--hp-surface)" strokeWidth={1.5} />
      );
    };

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-4">
        <div className="rounded-xl border border-line-soft p-4">
          <p className="text-xs text-muted">CPU Usage</p>
          <p className="text-xl font-black text-ink">{router.cpu}%</p>
        </div>
        <div className="rounded-xl border border-line-soft p-4">
          <p className="text-xs text-muted">Memory Usage</p>
          <p className="text-xl font-black text-ink">{router.memory}%</p>
        </div>
        <div className="rounded-xl border border-line-soft p-4">
          <p className="text-xs text-muted">Active Users</p>
          <p className="text-xl font-black text-ink">{connectedUserCount}</p>
        </div>
        <div className="rounded-xl border border-line-soft p-4">
          <p className="text-xs text-muted">Router Status</p>
          <p className={`text-xl font-black ${live === "Online" ? "text-ink" : "text-red-600"}`}>
            {live}
          </p>
        </div>
      </div>

      <article className="rounded-2xl border border-line bg-surface p-5 shadow-[0_8px_24px_rgba(26,26,26,0.06)]">
        <h3 className="mb-4 text-base font-bold text-ink">Status</h3>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <p className="text-xs text-muted">Status</p>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold ${
                live === "Online"
                  ? "bg-emerald-100 text-emerald-800"
                  : live === "Disabled"
                    ? "bg-slate-200 text-slate-700"
                    : "bg-red-100 text-red-700"
              }`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${live === "Online" ? "bg-emerald-600" : live === "Disabled" ? "bg-slate-500" : "bg-red-500"}`} />
              {live}
            </span>
          </div>
          <div>
            <p className="text-xs text-muted">Provisioning</p>
            <span className="inline-flex rounded-full px-2.5 py-1 text-xs font-bold bg-soft text-ink">
              {router.provisioningStatus}
            </span>
          </div>
          <div>
            <p className="text-xs text-muted">Last Connected</p>
            <p className="text-sm font-semibold text-ink">{router.lastConnectedAt ?? "Never"}</p>
          </div>
          <div>
            <p className="text-xs text-muted">Added At</p>
            <p className="text-sm font-semibold text-ink">{router.provisionedAt ?? "Not yet"}</p>
          </div>
          {router.lastError && live !== "Online" && (
            <div className="sm:col-span-2">
              <p className="text-xs text-muted">Last Error</p>
              <p className="text-sm font-semibold text-red-600">{router.lastError}</p>
            </div>
          )}
        </div>
      </article>

      <article data-testid="router-config-status" className="rounded-2xl border border-line bg-surface p-5 shadow-[0_8px_24px_rgba(26,26,26,0.06)]">
        <h3 className="mb-4 text-base font-bold text-ink">Configuration</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          {[
            ["Provisioned", router.provisionedAt ?? (router.provisioningStatus === "Provisioned" ? "Yes" : null)],
            ["SNMP monitoring", router.snmpConfigured ? "On" : null],
            ["Walled garden", router.walledGardenConfigured ? "Configured" : null],
            ["Services hardened", router.servicesHardened ? "Telnet, FTP and SSL off" : null],
            ["Hotspot files synced", router.hotspotFilesSyncedAt ?? null],
            ["Clock synced", router.timeSyncedAt ?? null],
            ["Script updated", router.scriptUpdatedAt ?? null],
            ["Connection", router.paused ? "Paused" : "Running"],
            ["Internet", router.disconnected ? "Disconnected (cut)" : "Connected"],
          ].map(([label, value]) => (
            <div key={label as string} data-testid="router-config-row" className="flex items-center justify-between gap-3 rounded-lg bg-soft-2 px-3 py-2">
              <span className="text-sm text-ink-2">{label}</span>
              <span className={`text-sm font-semibold ${value ? "text-ink" : "text-faint"}`}>{value ?? "Not yet"}</span>
            </div>
          ))}
        </div>
      </article>

      <article data-testid="router-activity" className="rounded-2xl border border-line bg-surface p-5 shadow-[0_8px_24px_rgba(26,26,26,0.06)]">
        <h3 className="mb-4 text-base font-bold text-ink">Recent activity on this router</h3>
        {(router.activity ?? []).length === 0 ? (
          <p className="text-sm text-faint">Nothing yet. Actions you run on this router appear here.</p>
        ) : (
          <ul className="space-y-2">
            {(router.activity ?? []).slice(0, 10).map((entry, index) => (
              <li key={`${entry.at}-${index}`} className="flex items-start justify-between gap-3 text-sm">
                <span className="text-ink">{entry.text}</span>
                <span className="shrink-0 text-xs text-faint">{entry.at}</span>
              </li>
            ))}
          </ul>
        )}
      </article>

      <article className="rounded-2xl border border-line bg-surface p-5 shadow-[0_8px_24px_rgba(26,26,26,0.06)]">
        <h3 className="mb-4 text-base font-bold text-ink">Connection Health</h3>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <p className="text-xs text-muted">Mode</p>
            <span className="inline-flex items-center gap-1 rounded-full bg-soft px-2.5 py-1 text-xs font-bold text-ink">
              {router.connectionMode}
            </span>
          </div>
          <div>
            <p className="text-xs text-muted">Health</p>
            <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold ${
              router.health === "ok" ? "bg-soft text-ink" : router.health === "checking" ? "bg-soft text-ink" : "bg-red-100 text-red-700"
            }`}>
              {router.health === "ok" ? <CheckCircle2 size={12} /> : null} {router.health === "ok" ? "OK" : router.health === "checking" ? "Checking" : "Error"}
            </span>
          </div>
          <div>
            <p className="text-xs text-muted">Health Checked</p>
            <p className="text-sm font-semibold text-ink">{router.lastConnectedAt ?? "Waiting for the router"}</p>
          </div>
        </div>
      </article>

      {/* Wi-Fi name, password and on/off live together under Hotspot → Network. */}
      <article className="rounded-2xl border border-line bg-surface p-5 shadow-[0_8px_24px_rgba(26,26,26,0.06)]">
        <h3 className="mb-4 text-base font-bold text-ink">Remote WinBox Access</h3>
        {(() => {
          const savedRemote = router.remoteAccessEnabled;
          const on = remoteDraft ?? savedRemote;
          const remoteDirty = remoteDraft !== null && remoteDraft !== savedRemote;
          const ready = savedRemote && on && !!router.winboxAddress && !String(router.winboxAddress).startsWith("192.168.216.") && router.winboxAddress !== "192.168.88.1";
          const address = ready ? String(router.winboxAddress).replace(/:8291$/, "") : "";
          return (
            <div data-testid="remote-winbox" className="mb-5 space-y-3">
              <div className="flex flex-wrap items-center gap-3">
                {/* Turning it on is all it takes: the cloud path is set up automatically. */}
                <button
                  type="button"
                  role="switch"
                  aria-checked={on}
                  data-testid="remote-switch"
                  onClick={() => setRemoteDraft(!on)}
                  className={`inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-xs font-bold shadow-sm transition ${
                    on ? "bg-primary text-on-primary" : "bg-slate-300 text-slate-700 hover:bg-slate-400"
                  }`}
                >
                  <span className={`flex h-4 w-8 items-center rounded-full p-0.5 ${on ? "justify-end bg-primary" : "justify-start bg-surface"}`}>
                    <span className="h-3 w-3 rounded-full bg-surface shadow" />
                  </span>
                  Remote access {on ? "ON" : "OFF"}
                </button>
                {remoteDirty && (
                  <InlineSaveCancel
                    testId="remote-switch-confirm"
                    onSave={() => {
                      toggleRemoteAccess(router.ip, on);
                      setRemoteDraft(null);
                    }}
                    onCancel={() => setRemoteDraft(null)}
                  />
                )}
              </div>
              {on ? (
                <div className="rounded-xl border border-line-soft p-4">
                  <p className="text-xs text-muted">WinBox connect address</p>
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    {ready ? (
                      <span className="font-mono text-base font-bold text-ink">{address}</span>
                    ) : remoteDirty ? (
                      <span className="text-sm font-semibold text-ink-2">Press Save to turn remote access on.</span>
                    ) : (
                      <span data-testid="remote-loading" className="inline-flex items-center gap-2 text-base font-bold text-ink">
                        <Spinner /> Getting the address…
                      </span>
                    )}
                    {ready && (
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard.writeText(address).then(
                            () => showToast(`Copied ${address}. Paste it into WinBox Connect.`),
                            () => showToast(`WinBox address: ${address}`),
                          );
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-bold text-ink hover:bg-soft-2"
                      >
                        <Copy size={13} /> Copy
                      </button>
                    )}
                  </div>
                  {!ready && !remoteDirty && <MovingBar className="mt-3" />}
                  <p className="mt-2 text-sm text-ink-2">
                    {ready
                      ? "Open WinBox on any computer, paste this address in Connect To, and log in with the router's username and password."
                      : remoteDirty
                        ? "Nothing changes on the router until you press Save."
                        : "The router sets this up by itself; the address appears here within about a minute (the router must be online)."}
                  </p>
                </div>
              ) : (
                <p className="text-sm text-ink-2">Turn remote access on to open this router in WinBox from anywhere. Nothing to install.</p>
              )}
            </div>
          );
        })()}

        <RouterOnOffBar router={router} />

        <div className="grid gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-line-soft p-4">
            <p className="text-xs text-muted">30-Day Uptime</p>
            <p className={`text-xl font-black ${router.uptime30Day !== null && router.uptime30Day < 95 ? "text-red-600" : "text-ink"}`}>
              {router.uptime30Day !== null ? `${router.uptime30Day}%` : "No data"}
            </p>
            {router.uptime30Day !== null && router.uptime30Day < 95 ? <p className="mt-1 text-xs font-semibold text-red-600">Needs attention</p> : null}
            <UptimeLine hours={router.seenHours} days={30} alert={router.uptime30Day !== null && router.uptime30Day < 95} />
          </div>
          <div className="rounded-xl border border-line-soft p-4">
            <p className="text-xs text-muted">7-Day Uptime</p>
            <p className="text-xl font-black text-ink">{router.uptime7Day !== null ? `${router.uptime7Day}%` : "No data"}</p>
            <p className="mt-1 text-xs text-muted">Last 7 days</p>
            <UptimeLine hours={router.seenHours} days={7} />
          </div>
          <div className="rounded-xl border border-line-soft p-4">
            <p className="text-xs text-muted">Current Uptime</p>
            <p className="text-xl font-black text-ink">{router.uptime || "Unknown"}</p>
            <p className={`mt-1 text-xs font-semibold ${live === "Online" ? "text-emerald-600" : "text-red-600"}`}>
              {live}
            </p>
          </div>
        </div>
      </article>

      <article className="rounded-2xl border border-line bg-surface p-5 shadow-[0_8px_24px_rgba(26,26,26,0.06)]">
        <h3 className="text-base font-bold text-ink">Hotspot Configuration</h3>
        <div className="mt-4 flex items-center gap-3">
          <button
            type="button"
            role="switch"
            aria-checked={hotspotOn}
            onClick={() => setHotspotOn((current) => !current)}
            className={`relative h-6 w-11 rounded-full ${hotspotOn ? "bg-primary" : "bg-line-strong"}`}
          >
            <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-surface ${hotspotOn ? "left-5" : "left-0.5"}`} />
          </button>
          <div>
            <p className="text-sm font-semibold text-ink">Enable Hotspot</p>
            <p className="text-xs text-muted">Configure hotspot service on this router</p>
          </div>
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1 block text-xs text-muted">Hotspot Network</span>
            <input value={network} onChange={(event) => setNetwork(event.target.value)} className="h-11 w-full rounded-xl border border-line px-3 font-mono text-sm outline-none focus:border-focus" />
            <span className="mt-1 block text-xs text-faint">Network range for hotspot clients</span>
          </label>
          <label className="block">
            <span className="mb-1 block text-xs text-muted">Gateway IP</span>
            <input value={gateway} onChange={(event) => setGateway(event.target.value)} className="h-11 w-full rounded-xl border border-line px-3 font-mono text-sm outline-none focus:border-focus" />
            <span className="mt-1 block text-xs text-faint">Gateway for hotspot network</span>
          </label>
          <label className="block">
            <span className="mb-1 block text-xs text-muted">DNS Servers</span>
            <input value={dnsServers} onChange={(event) => setDnsServers(event.target.value)} className="h-11 w-full rounded-xl border border-line px-3 font-mono text-sm outline-none focus:border-focus" />
            <span className="mt-1 block text-xs text-faint">DNS servers for hotspot clients</span>
          </label>
          <label className="block">
            <span className="mb-1 block text-xs text-muted">Hotspot DNS / login name</span>
            <span className="flex h-11 items-center rounded-xl border border-line px-3 text-sm">
              <span className="text-faint">http://</span>
              <input
                value={loginLabel}
                onChange={(event) =>
                  setLoginLabel(
                    event.target.value
                      .toLowerCase()
                      .replace(/[^a-z0-9.-]/g, "")
                      .replace(/\.{2,}/g, ".")
                      .slice(0, 48),
                  )
                }
                placeholder="wifi"
                className="mx-2 w-full bg-transparent font-mono outline-none"
              />
            </span>
            <span className="mt-1 block text-xs text-faint">
              Type your own name (not the router name). Customers open http://{loginLabelFrom(loginLabel)} when they connect.
            </span>
          </label>
        </div>
        <div className="mt-4">
          <DirtyApplyBar
            dirty={hotspotDirty}
            applying={applyingHotspot}
            onCancel={() => {
              setHotspotOn(savedHotspot.hotspotOn);
              setNetwork(savedHotspot.network);
              setGateway(savedHotspot.gateway);
              setDnsServers(savedHotspot.dnsServers);
              setLoginLabel(savedHotspot.loginLabel);
            }}
            onApply={async () => {
              const label = loginLabelFrom(loginLabel) || "wifi";
              setApplyingHotspot(true);
              try {
                updateRouterDetails(router.ip, {
                  hotspotEnabled: hotspotOn,
                  hotspotNetwork: network.trim(),
                  hotspotGatewayIp: gateway.trim(),
                  hotspotDnsServers: dnsServers.trim(),
                  dnsName: label,
                  hotspotLoginUrl: `http://${label}`,
                });
                await fetch("/api/routers/jobs", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ ip: router.ip, action: "push-to-router" }),
                }).catch(() => {});
                setSavedHotspot({
                  hotspotOn,
                  network: network.trim(),
                  gateway: gateway.trim(),
                  dnsServers: dnsServers.trim(),
                  loginLabel: label,
                });
                showToast("Hotspot settings saved. Packages, vouchers, and captive portal are being pushed.");
              } finally {
                setApplyingHotspot(false);
              }
            }}
            applyLabel="Apply"
            saveLabel="Save"
            hint="Hotspot changes are ready. Apply or Save pushes them to the router."
            testId="hotspot-apply"
          />
        </div>
        <p className="mt-2 flex items-center gap-1.5 text-xs text-muted">
          When do changes reach the router?
          <InfoTip>The login name and DNS servers are sent to the router on its next check-in. The network and gateway stay as this hotspot was set up.</InfoTip>
        </p>
      </article>

      <article className="rounded-2xl border border-line bg-surface p-5 shadow-[0_8px_24px_rgba(26,26,26,0.06)]" data-testid="free-wifi-panel">
        <h3 className="flex items-center gap-1.5 text-base font-bold text-ink">
          Free WiFi
          <InfoTip>Open internet for everyone on this hotspot (all APs / ports on the guest bridge) without a voucher. Turn it off anytime to require vouchers again.</InfoTip>
        </h3>
        <div className="mt-4 flex flex-wrap items-center gap-4">
          <button
            type="button"
            role="switch"
            aria-checked={!!router.freeWifiEnabled}
            data-testid="free-wifi-toggle"
            disabled={!hotspotOn || !!router.disconnected || !!router.paused}
            onClick={() => {
              const next = !router.freeWifiEnabled;
              const hours = Number(freeWifiHours);
              const until =
                next && hours > 0 ? Date.now() + hours * 3600_000 : null;
              updateRouterDetails(router.ip, {
                freeWifiEnabled: next,
                freeWifiUntilMs: next ? until : null,
              });
            }}
            className={`relative h-6 w-11 shrink-0 rounded-full disabled:opacity-40 ${router.freeWifiEnabled ? "bg-emerald-600" : "bg-line-strong"}`}
          >
            <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-surface ${router.freeWifiEnabled ? "left-5" : "left-0.5"}`} />
          </button>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-ink">
              {router.freeWifiEnabled ? "Free WiFi is on" : "Free WiFi is off"}
            </p>
            <p className="text-xs text-muted">
              {router.freeWifiEnabled
                ? router.freeWifiUntilMs
                  ? `Auto-off at ${new Date(router.freeWifiUntilMs).toLocaleString()}`
                  : "Stays free until you turn this off"
                : "Customers must use a voucher to get online"}
            </p>
          </div>
        </div>
        <label className="mt-4 block max-w-xs">
          <span className="mb-1 block text-xs text-muted">How long (when you turn Free WiFi on)</span>
          <select
            value={freeWifiHours}
            onChange={(e) => setFreeWifiHours(e.target.value)}
            disabled={!!router.freeWifiEnabled}
            className="h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-focus disabled:opacity-50"
            data-testid="free-wifi-duration"
          >
            <option value="0">Until I turn it off</option>
            <option value="1">1 hour</option>
            <option value="3">3 hours</option>
            <option value="6">6 hours</option>
            <option value="12">12 hours</option>
            <option value="24">24 hours</option>
          </select>
        </label>
        {(!hotspotOn || router.disconnected || router.paused) && (
          <p className="mt-3 text-xs font-semibold text-amber-700">
            {!hotspotOn
              ? "Enable Hotspot first."
              : router.disconnected
                ? "Reconnect the router before Free WiFi can work."
                : "Resume the router before Free WiFi can work."}
          </p>
        )}
      </article>

      <article className="rounded-2xl border border-line bg-surface p-5 shadow-[0_8px_24px_rgba(26,26,26,0.06)]">
        <h3 className="text-base font-bold text-ink">Router Access</h3>
        <p className="mt-1 text-sm text-muted">Remote access configuration</p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <p className="text-xs text-muted">Connection Mode</p>
            <p className="text-sm font-semibold text-ink">
              {!router.remoteAccessEnabled
                ? "Remote off"
                : router.winboxReach === "direct"
                  ? "Public WinBox"
                  : "WireGuard VPN"}
            </p>
          </div>
          {router.remoteAccessEnabled && router.winboxReach === "direct" ? (
            // Public WinBox goes through the HotspotPro relay: no WireGuard tunnel, so no tunnel IP to show.
            <div>
              <p className="flex items-center gap-1 text-xs text-muted">
                WinBox address <InfoTip>Through the HotspotPro relay. No WireGuard tunnel is needed.</InfoTip>
              </p>
              <p className="font-mono text-sm font-semibold text-ink">{router.winboxAddress || "assigning…"}</p>
            </div>
          ) : (
            <div>
              <p className="flex items-center gap-1 text-xs text-muted">
                WireGuard Tunnel IP
                <InfoTip>
                  {!router.remoteAccessEnabled
                    ? "Enable remote access to assign the tunnel IP."
                    : router.wireguardConfig
                      ? "Use this address in WinBox after the WireGuard tunnel is on."
                      : "Assigned. Waiting for the router to upload the WireGuard file."}
                </InfoTip>
              </p>
              <p className="text-sm font-semibold text-ink">
                {!router.remoteAccessEnabled ? "—" : router.wireguardTunnelIp || "192.168.216.1"}
              </p>
            </div>
          )}
        </div>
        <div className="mt-4">
          <p className="flex items-center gap-1.5 text-sm font-semibold text-ink">
            API Credentials
            <InfoTip>API credentials for router management. After the tunnel is up, this login answers on port 8728 inside the tunnel and on the admin port.</InfoTip>
          </p>
          <p className="mt-1 font-mono text-sm text-ink">Username: {router.apiUsername || "hotspotpro"}</p>
          <p className="font-mono text-sm text-ink">
            Password: {router.apiPassword ? (showPassword ? router.apiPassword : "•".repeat(8)) : "Created when the router checks in"}
          </p>
          <button type="button" onClick={() => setShowPassword((current) => !current)} className="mt-1 text-xs font-semibold text-ink-2">
            {showPassword ? "Hide password" : "Show password"}
          </button>
        </div>
        <RouterLabelCard router={router} />
      </article>

      <article className="rounded-2xl border border-line bg-surface p-5 shadow-[0_8px_24px_rgba(26,26,26,0.06)]">
        <h3 className="mb-4 text-base font-bold text-ink">Performance Overview</h3>
        {level !== "ok" && (
          <div
            data-testid="perf-alert"
            data-level={level}
            className={`mb-4 flex items-start gap-3 rounded-xl p-3 text-sm ${level === "overload" ? "bg-tint text-ink" : "bg-tint text-ink"}`}
          >
            <AlertTriangle size={18} className="mt-0.5 shrink-0" />
            <div>
              <p className="font-bold">
                {level === "overload" ? "Router is overloaded" : "Router is under heavy load"}: {strained}
              </p>
              <p className="text-xs">
                {level === "overload"
                  ? "Above 90% the router can slow down, drop connected users, or restart on its own. Reduce connected users, add a second router, or upgrade the hardware."
                  : "Above 75% it is close to its limit. If it keeps climbing, users may see slow browsing or dropped connections."}
              </p>
            </div>
          </div>
        )}
        <div className="h-[220px]">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={perfData}>
              <CartesianGrid vertical={false} strokeDasharray="3 3" />
              <XAxis dataKey="t" hide />
              <YAxis tick={{ fontSize: 11 }} domain={[0, 100]} />
              <Tooltip />
              <ReferenceLine y={WARN_AT} stroke="var(--hp-chart)" strokeDasharray="4 4" label={{ value: "Warning 75%", position: "insideTopLeft", fontSize: 10, fill: "var(--hp-chart)" }} />
              <ReferenceLine y={OVERLOAD_AT} stroke="var(--hp-chart)" strokeWidth={2} label={{ value: "Overload 90%", position: "insideTopLeft", fontSize: 10, fill: "var(--hp-chart)" }} />
              <Line type="monotone" dataKey="cpu" stroke="var(--hp-muted)" strokeWidth={2} dot={dotFor("cpu")} name="CPU" />
              <Line type="monotone" dataKey="memory" stroke="var(--hp-chart)" strokeWidth={2} dot={dotFor("memory")} name="Memory" />
            </LineChart>
          </ResponsiveContainer>
        </div>
        <p className="mt-2 flex items-center gap-1.5 text-xs text-faint">
          How to read this chart
          <InfoTip>Red line = overload limit (90%). Dots turn amber above 75% and red above 90%.</InfoTip>
        </p>
      </article>

      <article className="rounded-2xl border border-line bg-surface p-5 shadow-[0_8px_24px_rgba(26,26,26,0.06)]">
        <h3 className="mb-4 text-base font-bold text-ink">Device Information</h3>
        <div className="mb-5 border-b border-line-soft pb-5">
          <RouterPictureCard router={router} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <p className="text-xs text-muted">RouterOS Version</p>
            <span className="inline-flex rounded-full bg-soft px-2.5 py-1 text-xs font-bold text-ink">{router.routerOSVersion || "Waiting"}</span>
          </div>
          <div>
            <p className="text-xs text-muted">Device Name</p>
            <span className="inline-flex rounded-full bg-soft px-2.5 py-1 text-xs font-bold text-ink">{router.name}</span>
          </div>
          <div>
            <p className="text-xs text-muted">Hardware Model</p>
            <span className="inline-flex rounded-full bg-soft px-2.5 py-1 text-xs font-bold text-ink">
              {router.hardwareModel || (live === "Online" ? "Reporting…" : "Waiting for check-in")}
            </span>
          </div>
          <div>
            <p className="text-xs text-muted">Board serial</p>
            <span className="inline-flex rounded-full bg-soft px-2.5 py-1 text-xs font-bold text-ink">
              {router.hardwareSerial || router.softwareId || (live === "Online" ? "Reporting…" : "Waiting for check-in")}
            </span>
          </div>
          <div>
            <p className="text-xs text-muted">Architecture</p>
            <span className="inline-flex rounded-full bg-slate-200 px-2.5 py-1 text-xs font-bold text-slate-700">
              {router.architecture || (live === "Online" ? "Reporting…" : "Waiting")}
            </span>
          </div>
          <div>
            <p className="text-xs text-muted">CPU Count</p>
            <span className="inline-flex rounded-full bg-soft px-2.5 py-1 text-xs font-bold text-ink">{router.cpuCount}</span>
          </div>
        </div>
      </article>

      <article className="rounded-2xl border border-line bg-surface p-5 shadow-[0_8px_24px_rgba(26,26,26,0.06)]">
        <h3 className="mb-4 text-base font-bold text-ink">General Information</h3>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <p className="text-xs text-muted">Management IP</p>
            <p className="font-mono text-sm font-semibold text-ink">{router.wanAddress || "192.168.88.1"}</p>
          </div>
          <div>
            <p className="text-xs text-muted">Username</p>
            <span className="inline-flex rounded-full bg-soft px-2.5 py-1 text-xs font-bold text-ink">{router.apiUsername || "Waiting for setup"}</span>
          </div>
          <div>
            <p className="text-xs text-muted">Password</p>
            <div className="flex items-center gap-2">
              <span className="font-mono text-sm text-ink">
                {router.apiPassword ? (showPassword ? router.apiPassword : "•".repeat(8)) : "Created when the router finishes setup"}
              </span>
              <button type="button" onClick={() => setShowPassword((c) => !c)} className="text-faint hover:text-ink-2">
                {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
              <button
                type="button"
                onClick={() => { navigator.clipboard?.writeText(router.apiPassword); showToast("Password copied."); }}
                className="text-faint hover:text-ink-2"
              >
                <Copy size={14} />
              </button>
            </div>
          </div>
          {router.hotspotEnabled && (
            <div data-testid="hotspot-range">
              <p className="text-xs text-muted">Hotspot network</p>
              <p className="font-mono text-sm font-semibold text-ink">
                {router.hotspotNetwork} <span className="text-muted">(router {router.hotspotGatewayIp})</span>
              </p>
            </div>
          )}
          <div>
            <p className="text-xs text-muted">API Port</p>
            <span className="inline-flex rounded-full bg-soft px-2.5 py-1 text-xs font-bold text-ink">{router.port || 8728}</span>
          </div>
        </div>
      </article>

      {router.hotspotEnabled && (
        <article className="rounded-2xl border border-line bg-surface p-5 shadow-[0_8px_24px_rgba(26,26,26,0.06)]">
          <h3 className="text-base font-bold text-ink">Customer login</h3>
          <p className="mt-1 text-sm text-muted">
            WiFi always opens your HotspotPro site portal. Choose how vouchers are authenticated when the customer taps Connect.
          </p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {([
              [
                "cloud",
                "Cloud RADIUS",
                radiusOn
                  ? "MikroTik asks HotspotPro over RADIUS for every voucher. Cloud voucher management is the source of truth."
                  : "Needs HOTSPOTPRO_RADIUS=on on a host with public UDP 1812/1813 (VPS or Fly). This API host cannot receive RADIUS yet.",
              ],
              ["local", "HotspotPro vouchers", "The site checks the voucher, then applies it on the MikroTik so Connect works."],
            ] as const).map(([id, label, detail]) => {
              const selected = (router.loginMode === "cloud" ? "cloud" : "local") === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    if (id === "cloud" && !radiusOn) {
                      showToast("Turn on cloud RADIUS on a UDP-capable host first (HOTSPOTPRO_RADIUS=on + public IP). Until then, vouchers stay on the router path.");
                      if ((router.loginMode ?? "local") !== "local") updateRouterDetails(router.ip, { loginMode: "local" });
                      return;
                    }
                    if (!selected) {
                      updateRouterDetails(router.ip, {
                        loginMode: id,
                        ...(id === "cloud" && radiusHost
                          ? { radiusAddress: radiusHost, radiusAuthPort: 1812, radiusAccountingPort: 1813 }
                          : id === "local"
                            ? { radiusAddress: null }
                            : {}),
                      });
                    }
                  }}
                  className={`rounded-xl border-2 p-4 text-left ${selected ? "border-focus bg-soft" : "border-line"}`}
                >
                  <span className="text-sm font-bold text-ink">{label}{selected ? " · in use" : ""}</span>
                  <span className="mt-1 block text-xs text-muted">{detail}</span>
                </button>
              );
            })}
          </div>
        </article>
      )}

      <article className="rounded-2xl border border-line bg-surface p-5 shadow-[0_8px_24px_rgba(26,26,26,0.06)]">
        <h3 className="mb-4 text-base font-bold text-ink">RADIUS Configuration</h3>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <p className="text-xs text-muted">RADIUS Address</p>
            <span className="inline-flex rounded-full bg-soft px-2.5 py-1 text-xs font-bold text-ink">
              {router.loginMode === "cloud" && radiusOn
                ? router.radiusAddress || radiusHost || "Waiting for check-in…"
                : "Not used — vouchers stay on the router"}
            </span>
          </div>
          <div>
            <p className="text-xs text-muted">Secret</p>
            <div className="flex flex-wrap items-center gap-2" data-testid="radius-secret">
              <span className="break-all font-mono text-sm text-ink">{showSecret && radiusSecret ? radiusSecret : "••••••••"}</span>
              <button
                type="button"
                aria-label={showSecret ? "Hide secret" : "Show secret"}
                data-testid="radius-secret-toggle"
                onClick={() => void revealSecret()}
                className="inline-flex items-center gap-1 rounded-lg border border-line-strong bg-surface px-2 py-1 text-xs font-bold text-ink hover:bg-soft"
              >
                {showSecret ? <EyeOff size={13} /> : <Eye size={13} />}
                {showSecret ? "Hide" : "Show"}
              </button>
              <button
                type="button"
                aria-label="Copy secret"
                onClick={async () => {
                  const value = radiusSecret ?? (await loadSecret());
                  if (!value) return;
                  void navigator.clipboard?.writeText(value);
                  showToast("RADIUS secret copied.");
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-line-strong bg-surface px-2 py-1 text-xs font-bold text-ink hover:bg-soft"
              >
                <Copy size={13} />
                Copy
              </button>
            </div>
          </div>
          <div>
            <p className="text-xs text-muted">Accounting Port</p>
            <span className="inline-flex rounded-full bg-soft px-2.5 py-1 text-xs font-bold text-ink">{router.radiusAccountingPort || 1813}</span>
          </div>
          <div>
            <p className="text-xs text-muted">Auth Port</p>
            <span className="inline-flex rounded-full bg-soft px-2.5 py-1 text-xs font-bold text-ink">{router.radiusAuthPort || 1812}</span>
          </div>
        </div>
      </article>
    </div>
  );
}
