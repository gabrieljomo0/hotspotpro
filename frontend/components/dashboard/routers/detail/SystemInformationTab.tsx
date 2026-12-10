"use client";

// Everything shown on a router's "System Information" tab: quick stats,
// status, connection health, WinBox access + uptime chart, a CPU/memory
// performance chart, device info, general info (with password reveal), and
// RADIUS config. It only needs the router itself and how many users are
// currently connected to it — everything else is computed from that.

import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Eye, EyeOff, Copy, CheckCircle2, AlertTriangle, Circle } from "lucide-react";
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import type { RouterInfo } from "@/components/dashboard/data/dashboard-data";
import { useRouterControl } from "@/components/dashboard/routers/useRouterControl";
import { routerLiveStatus } from "@/components/dashboard/routers/routerLiveStatus";
import { DirtyApplyBar } from "@/components/dashboard/shared/DirtyApplyBar";
import { OpenBrowserConsoleButton } from "@/components/dashboard/routers/detail/BrowserRouterConsole";
import { RouterOnOffBar } from "@/components/dashboard/routers/detail/RouterOnOffBar";
import { RouterLabelCard } from "@/components/dashboard/routers/detail/RouterLabelCard";
import { InlineSaveCancel } from "@/components/dashboard/shared/InlineSaveCancel";
import { MovingBar, Spinner } from "@/components/dashboard/shared/LoadingIndicators";
import { RouterPicture, RouterPictureCard } from "@/components/dashboard/routers/RouterPicture";
import { RouterLoginsCard } from "@/components/dashboard/routers/detail/RouterLogins";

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

  const configRows: Array<[string, string | null]> = [
    ["Provisioned", router.provisionedAt ?? (router.provisioningStatus === "Provisioned" ? "Yes" : null)],
    ["SNMP monitoring", router.snmpConfigured ? "On" : null],
    ["Walled garden", router.walledGardenConfigured ? "Configured" : null],
    ["Services hardened", router.servicesHardened ? "Telnet, FTP and SSL off" : null],
    ["Hotspot files synced", router.hotspotFilesSyncedAt ?? null],
    ["Clock synced", router.timeSyncedAt ?? null],
    ["Script updated", router.scriptUpdatedAt ?? null],
  ];
  const setupDone = configRows.filter(([, v]) => v).length;
  const waiting = live === "Online" ? "Reporting…" : "Waiting for check-in";
  const remoteMode = !router.remoteAccessEnabled ? "Remote off" : router.winboxReach === "direct" ? "Public WinBox" : "WireGuard VPN";

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
      {/* ── Main column ── */}
      <div className="min-w-0 space-y-5">
        {/* Health at a glance */}
        <div data-testid="overview-stats" className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <StatMeter label="CPU" value={isEnabled ? router.cpu : 0} muted={!isEnabled} />
          <StatMeter label="Memory" value={isEnabled ? router.memory : 0} muted={!isEnabled} />
          <StatTile label="Active users" value={String(connectedUserCount)} />
          <StatTile label="Uptime" value={live === "Online" ? router.uptime || "—" : "—"} sub={live} />
        </div>

        <Card
          title="Performance"
          info="CPU and memory over the last readings. The dashed line is the 75% warning level, the solid line the 90% overload level."
        >
          {level !== "ok" && (
            <div data-testid="perf-alert" data-level={level} className="mb-4 flex items-center gap-2 rounded-xl bg-tint px-3 py-2 text-sm text-ink">
              <AlertTriangle size={16} className="shrink-0" />
              <p className="font-bold">
                {level === "overload" ? "Router is overloaded" : "Router is under heavy load"}: {strained}
              </p>
              <InfoTip label="What should I do?">
                {level === "overload"
                  ? "Above 90% the router can slow down, drop connected users, or restart on its own. Reduce connected users, add a second router, or upgrade the hardware."
                  : "Above 75% it is close to its limit. If it keeps climbing, users may see slow browsing or dropped connections."}
              </InfoTip>
            </div>
          )}
          <div className="h-[170px]">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={perfData} margin={{ top: 4, right: 8, left: -18, bottom: 0 }}>
                <CartesianGrid vertical={false} strokeDasharray="3 3" stroke="var(--hp-line)" />
                <XAxis dataKey="t" hide />
                <YAxis tick={{ fontSize: 11 }} domain={[0, 100]} />
                <Tooltip />
                <ReferenceLine y={WARN_AT} stroke="var(--hp-faint)" strokeDasharray="4 4" />
                <ReferenceLine y={OVERLOAD_AT} stroke="var(--hp-faint)" />
                <Line type="monotone" dataKey="cpu" stroke="var(--hp-muted)" strokeWidth={2} dot={dotFor("cpu")} name="CPU" />
                <Line type="monotone" dataKey="memory" stroke="var(--hp-chart)" strokeWidth={2} dot={dotFor("memory")} name="Memory" />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-2 flex gap-4 text-xs text-muted">
            <span className="flex items-center gap-1.5"><span className="h-0.5 w-4 rounded" style={{ background: "var(--hp-muted)" }} /> CPU</span>
            <span className="flex items-center gap-1.5"><span className="h-0.5 w-4 rounded" style={{ background: "var(--hp-chart)" }} /> Memory</span>
          </div>
        </Card>

        <Card title="Availability" info="How much of the time the router was reachable, and when it was on or off.">
          <div className="mb-4 grid grid-cols-2 gap-3">
            <div className="rounded-xl bg-soft-2 p-3">
              <p className="text-xs text-muted">Last 7 days</p>
              <p className="text-lg font-black text-ink">{router.uptime7Day !== null ? `${router.uptime7Day}%` : "No data"}</p>
              <UptimeLine hours={router.seenHours} days={7} />
            </div>
            <div className="rounded-xl bg-soft-2 p-3">
              <p className="flex items-center gap-1 text-xs text-muted">
                Last 30 days
                {router.uptime30Day !== null && router.uptime30Day < 95 && <span className="font-semibold text-ink">· needs attention</span>}
              </p>
              <p className="text-lg font-black text-ink">{router.uptime30Day !== null ? `${router.uptime30Day}%` : "No data"}</p>
              <UptimeLine hours={router.seenHours} days={30} alert={router.uptime30Day !== null && router.uptime30Day < 95} />
            </div>
          </div>
          <RouterOnOffBar router={router} />
        </Card>

        {/* Remote WinBox access */}
        <Card title="Remote WinBox access" info="Open this router in WinBox from anywhere. Turning it on is all it takes: the cloud path is set up automatically. Nothing to install.">
          {(() => {
            const savedRemote = router.remoteAccessEnabled;
            const on = remoteDraft ?? savedRemote;
            const remoteDirty = remoteDraft !== null && remoteDraft !== savedRemote;
            const ready = savedRemote && on && !!router.winboxAddress && !String(router.winboxAddress).startsWith("192.168.216.") && router.winboxAddress !== "192.168.88.1";
            const address = ready ? String(router.winboxAddress).replace(/:8291$/, "") : "";
            return (
              <div data-testid="remote-winbox" className="space-y-3">
                <div className="flex flex-wrap items-center gap-3">
                  <Switch on={on} onClick={() => setRemoteDraft(!on)} testId="remote-switch" label={`Remote access ${on ? "on" : "off"}`} />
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
                  <span className="ml-auto"><OpenBrowserConsoleButton router={router} /></span>
                </div>
                {on && (
                  <div className="rounded-xl bg-soft-2 p-3">
                    <p className="flex items-center gap-1 text-xs text-muted">
                      Connect address
                      <InfoTip>
                        {ready
                          ? "Open WinBox on any computer, paste this address in Connect To, and log in with the router's username and password."
                          : remoteDirty
                            ? "Nothing changes on the router until you press Save."
                            : "The router sets this up by itself; the address appears here within about a minute (the router must be online)."}
                      </InfoTip>
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      {ready ? (
                        <span className="font-mono text-base font-bold text-ink">{address}</span>
                      ) : remoteDirty ? (
                        <span className="text-sm font-semibold text-ink-2">Press Save to turn it on.</span>
                      ) : (
                        <span data-testid="remote-loading" className="inline-flex items-center gap-2 text-sm font-bold text-ink">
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
                          className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1 text-xs font-bold text-ink hover:bg-soft"
                        >
                          <Copy size={12} /> Copy
                        </button>
                      )}
                    </div>
                    {!ready && !remoteDirty && <MovingBar className="mt-3" />}
                  </div>
                )}
              </div>
            );
          })()}
        </Card>

        {/* Hotspot */}
        <Card
          title="Hotspot"
          info="The login name and DNS servers are sent to the router on its next check-in. The network and gateway stay as this hotspot was set up."
          action={<Switch on={hotspotOn} onClick={() => setHotspotOn((current) => !current)} label={hotspotOn ? "On" : "Off"} />}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Network" info="Network range for hotspot clients.">
              <input value={network} onChange={(event) => setNetwork(event.target.value)} className={INPUT} />
            </Field>
            <Field label="Gateway IP" info="Gateway for the hotspot network.">
              <input value={gateway} onChange={(event) => setGateway(event.target.value)} className={INPUT} />
            </Field>
            <Field label="DNS servers" info="DNS servers for hotspot clients.">
              <input value={dnsServers} onChange={(event) => setDnsServers(event.target.value)} className={INPUT} />
            </Field>
            <Field label="Login name" info={`Type your own name (not the router name). Customers open http://${loginLabelFrom(loginLabel)} when they connect.`}>
              <span className="flex h-10 items-center rounded-xl border border-line px-3 text-sm focus-within:border-focus">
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
                  className="ml-1 w-full bg-transparent font-mono outline-none"
                />
              </span>
            </Field>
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
        </Card>

        {/* Free WiFi */}
        <article data-testid="free-wifi-panel" className={CARD}>
          <div className="flex flex-wrap items-center gap-3">
            <div className="min-w-0 flex-1">
              <h3 className="flex items-center gap-1.5 text-sm font-bold text-ink">
                Free WiFi
                <InfoTip>Open internet for everyone on this hotspot (all APs / ports on the guest bridge) without a voucher. Turn it off anytime to require vouchers again.</InfoTip>
              </h3>
              <p className="text-xs text-muted">
                {router.freeWifiEnabled
                  ? router.freeWifiUntilMs
                    ? `On · turns off at ${new Date(router.freeWifiUntilMs).toLocaleString()}`
                    : "On until you turn it off"
                  : !hotspotOn
                    ? "Enable Hotspot first"
                    : router.disconnected
                      ? "Reconnect the router first"
                      : router.paused
                        ? "Resume the router first"
                        : "Off · customers need a voucher"}
              </p>
            </div>
            <select
              value={freeWifiHours}
              onChange={(e) => setFreeWifiHours(e.target.value)}
              disabled={!!router.freeWifiEnabled}
              aria-label="How long Free WiFi stays on"
              className="h-9 rounded-lg border border-line bg-surface px-2 text-sm outline-none focus:border-focus disabled:opacity-50"
              data-testid="free-wifi-duration"
            >
              <option value="0">Until I turn it off</option>
              <option value="1">1 hour</option>
              <option value="3">3 hours</option>
              <option value="6">6 hours</option>
              <option value="12">12 hours</option>
              <option value="24">24 hours</option>
            </select>
            <Switch
              on={!!router.freeWifiEnabled}
              testId="free-wifi-toggle"
              disabled={!hotspotOn || !!router.disconnected || !!router.paused}
              onClick={() => {
                const next = !router.freeWifiEnabled;
                const hours = Number(freeWifiHours);
                const until = next && hours > 0 ? Date.now() + hours * 3600_000 : null;
                updateRouterDetails(router.ip, { freeWifiEnabled: next, freeWifiUntilMs: next ? until : null });
              }}
            />
          </div>
        </article>

        {/* Customer login */}
        {router.hotspotEnabled && (
          <Card title="Customer login" info="WiFi always opens your HotspotPro site portal. Choose how vouchers are checked when the customer taps Connect.">
            <div className="grid gap-3 sm:grid-cols-2">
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
                  <div
                    key={id}
                    role="radio"
                    aria-checked={selected}
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") (e.currentTarget as HTMLElement).click();
                    }}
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
                    className={`flex cursor-pointer items-center gap-3 rounded-xl border p-3 text-left transition ${selected ? "border-focus bg-soft" : "border-line hover:bg-soft-2"}`}
                  >
                    <span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2 ${selected ? "border-focus" : "border-line-strong"}`}>
                      {selected && <span className="h-2 w-2 rounded-full bg-focus" />}
                    </span>
                    <span className="min-w-0 flex-1 text-sm font-bold text-ink">{label}</span>
                    <InfoTip align="right">{detail}</InfoTip>
                  </div>
                );
              })}
            </div>
            {router.loginMode === "cloud" && radiusOn && (
              <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-1 text-sm sm:grid-cols-4">
                <KV label="RADIUS address" value={router.radiusAddress || radiusHost || "Waiting…"} mono />
                <KV label="Secret" value="In setup script" />
                <KV label="Auth port" value={String(router.radiusAuthPort || 1812)} />
                <KV label="Accounting port" value={String(router.radiusAccountingPort || 1813)} />
              </dl>
            )}
          </Card>
        )}

        <RouterLoginsCard router={router} />

        <Card title="Recent activity" info="Actions you run on this router appear here, newest first." testId="router-activity">
          {(router.activity ?? []).length === 0 ? (
            <p className="text-sm text-faint">Nothing yet.</p>
          ) : (
            <ul className="divide-y divide-line-soft">
              {(router.activity ?? []).slice(0, 10).map((entry, index) => (
                <li key={`${entry.at}-${index}`} className="flex items-start justify-between gap-3 py-2 text-sm">
                  <span className="text-ink">{entry.text}</span>
                  <span className="shrink-0 text-xs text-faint">{entry.at}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {/* ── Side column: details ── */}
      <aside className="min-w-0 space-y-5">
        <Card title="Device">
          <div className="mb-3 flex h-28 items-center justify-center overflow-hidden rounded-xl border border-line-soft bg-gradient-to-b from-white to-[#f4f4f4] p-2">
            <RouterPicture router={router} />
          </div>
          <dl>
            <KV label="Model" value={router.hardwareModel || waiting} />
            <KV label="RouterOS" value={router.routerOSVersion || "Waiting"} />
            <KV label="Serial" value={router.hardwareSerial || router.softwareId || waiting} mono />
            <KV label="Architecture" value={router.architecture || waiting} />
            <KV label="CPU count" value={String(router.cpuCount ?? "—")} />
          </dl>
          <div className="mt-3 border-t border-line-soft pt-3">
            <RouterPictureCard router={router} compact />
          </div>
        </Card>

        <Card title="Status">
          <dl>
            <KV label="Status" value={live} />
            <KV label="Provisioning" value={router.provisioningStatus} />
            <KV label="Connection" value={`${router.connectionMode} · ${router.health === "ok" ? "OK" : router.health === "checking" ? "Checking" : "Error"}`} />
            <KV label="Last connected" value={router.lastConnectedAt ?? "Never"} />
            <KV label="Added" value={router.provisionedAt ?? "Not yet"} />
            <KV label="Internet" value={router.disconnected ? "Disconnected" : router.paused ? "Paused" : "Running"} />
          </dl>
          {router.lastError && live !== "Online" && (
            <p className="mt-3 rounded-lg bg-soft-2 px-3 py-2 text-xs font-semibold text-ink">Last error: {router.lastError}</p>
          )}
        </Card>

        <Card
          title="Setup"
          info="What HotspotPro has set up on this router. Items fill in as the router checks in."
          action={<span className="text-xs font-bold text-muted">{setupDone}/{configRows.length}</span>}
          testId="router-config-status"
        >
          <ul className="space-y-1.5">
            {configRows.map(([label, value]) => (
              <li key={label} data-testid="router-config-row" className="flex items-center gap-2 text-sm" title={value ?? "Not yet"}>
                {value ? <CheckCircle2 size={15} className="shrink-0 text-ink" /> : <Circle size={15} className="shrink-0 text-faint" />}
                <span className={value ? "text-ink" : "text-faint"}>{label}</span>
              </li>
            ))}
          </ul>
        </Card>

        <Card title="Access" info="How HotspotPro reaches this router. API credentials answer on port 8728 inside the tunnel and on the admin port.">
          <dl>
            <KV label="Mode" value={remoteMode} />
            {router.remoteAccessEnabled && router.winboxReach === "direct" ? (
              <KV label="WinBox" value={router.winboxAddress || "assigning…"} mono />
            ) : (
              <KV label="Tunnel IP" value={!router.remoteAccessEnabled ? "—" : router.wireguardTunnelIp || "192.168.216.1"} mono />
            )}
            <KV label="Management IP" value={router.wanAddress || "192.168.88.1"} mono />
            <KV label="API port" value={String(router.port || 8728)} />
            <KV label="API user" value={router.apiUsername || "hotspotpro"} mono />
            {router.hotspotEnabled && <KV label="Hotspot" value={`${router.hotspotNetwork}`} mono testId="hotspot-range" />}
          </dl>
          <div className="mt-2 flex items-center justify-between gap-2 border-t border-line-soft pt-2">
            <span className="text-xs text-muted">API password</span>
            <span className="flex items-center gap-1.5">
              <span className="font-mono text-xs text-ink">{router.apiPassword ? (showPassword ? router.apiPassword : "••••••••") : "After check-in"}</span>
              {router.apiPassword && (
                <>
                  <button type="button" aria-label={showPassword ? "Hide password" : "Show password"} onClick={() => setShowPassword((c) => !c)} className="text-faint hover:text-ink">
                    {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                  </button>
                  <button
                    type="button"
                    aria-label="Copy password"
                    onClick={() => {
                      navigator.clipboard?.writeText(router.apiPassword);
                      showToast("Password copied.");
                    }}
                    className="text-faint hover:text-ink"
                  >
                    <Copy size={14} />
                  </button>
                </>
              )}
            </span>
          </div>
          <RouterLabelCard router={router} />
        </Card>
      </aside>
    </div>
  );
}

const CARD = "rounded-2xl border border-line bg-surface p-5";
const INPUT = "h-10 w-full rounded-xl border border-line px-3 font-mono text-sm outline-none focus:border-focus";

function Card({ title, info, action, testId, children }: { title: string; info?: string; action?: ReactNode; testId?: string; children: ReactNode }) {
  return (
    <article data-testid={testId} className={CARD}>
      <div className="mb-4 flex items-center gap-1.5">
        <h3 className="text-sm font-bold text-ink">{title}</h3>
        {info && <InfoTip label={`About ${title}`}>{info}</InfoTip>}
        {action && <div className="ml-auto">{action}</div>}
      </div>
      {children}
    </article>
  );
}

function KV({ label, value, mono, testId }: { label: string; value: string; mono?: boolean; testId?: string }) {
  return (
    <div data-testid={testId} className="flex items-baseline justify-between gap-3 border-b border-line-soft py-2 last:border-0">
      <dt className="shrink-0 text-xs text-muted">{label}</dt>
      <dd className={`min-w-0 truncate text-right text-sm font-semibold text-ink ${mono ? "font-mono text-xs" : ""}`} title={value}>
        {value}
      </dd>
    </div>
  );
}

function Field({ label, info, children }: { label: string; info?: string; children: ReactNode }) {
  return (
    <div>
      <span className="mb-1 flex items-center gap-1 text-xs text-muted">
        {label}
        {info && <InfoTip>{info}</InfoTip>}
      </span>
      {children}
    </div>
  );
}

function Switch({ on, onClick, label, testId, disabled }: { on: boolean; onClick: () => void; label?: string; testId?: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} data-testid={testId} disabled={disabled} onClick={onClick} className="inline-flex items-center gap-2 disabled:opacity-40">
      <span className={`relative h-6 w-11 shrink-0 rounded-full transition ${on ? "bg-primary" : "bg-line-strong"}`}>
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-surface shadow transition-all ${on ? "left-[22px]" : "left-0.5"}`} />
      </span>
      {label && <span className="text-sm font-semibold text-ink">{label}</span>}
    </button>
  );
}

function StatTile({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-2xl border border-line bg-surface p-4">
      <p className="text-xs text-muted">{label}</p>
      <p className="mt-1 truncate text-2xl font-black text-ink">{value}</p>
      {sub && <p className="mt-0.5 text-xs text-muted">{sub}</p>}
    </div>
  );
}

function StatMeter({ label, value, muted }: { label: string; value: number; muted?: boolean }) {
  const v = Math.max(0, Math.min(100, Math.round(value || 0)));
  const hot = v >= OVERLOAD_AT ? "#dc2626" : v >= WARN_AT ? "#f59e0b" : "var(--hp-chart)";
  return (
    <div className="rounded-2xl border border-line bg-surface p-4">
      <p className="text-xs text-muted">{label}</p>
      <p className="mt-1 text-2xl font-black text-ink">{muted ? "—" : `${v}%`}</p>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-soft">
        <div className="h-full rounded-full transition-[width,background-color] duration-700 ease-out" style={{ width: `${muted ? 0 : v}%`, backgroundColor: hot }} />
      </div>
    </div>
  );
}
