"use client";

// Advanced on a router's page: the full router settings, in sub-tabs (Basic Network, Security & Access,
// DNS & Time, Wireless, Bandwidth & Queue, Hotspot & PPPoE, Advanced). Apply turns a section into
// RouterOS commands and queues them; the router picks them up on its next check-in and reports back.

import { tabStore } from "@/lib/tabView";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, Clock, Globe, Lock, LockOpen, RotateCcw, Settings, Wifi, Zap } from "lucide-react";

import type { RouterInfo } from "@/components/dashboard/data/dashboard-data";
import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { saveSettingEntry, savedText, saveToRouter } from "@/components/dashboard/shared/backgroundSave";
import { HotspotSizingPanel } from "@/components/dashboard/routers/HotspotSizingPanel";
import { PEAK_PLANS, parseLanIp, planFor, type PeakChoice } from "@/components/dashboard/routers/hotspotSizing";
import { RouterWifiCard } from "@/components/dashboard/routers/detail/RouterWifiCard";

import { Card, Field, Text, Tick, Synced, inputClass } from "./formParts";
import {
  basicScript,
  defaultSettings,
  dnsScript,
  HOTSPOT_BRIDGE,
  HOTSPOT_POOL,
  LAN_BRIDGE,
  LAN_POOL,
  portChoices,
  problems,
  securityScript,
  SERVICE_HELP,
  SERVICE_LABELS,
  type RouterSettings,
  type ServiceKey,
} from "./settingsScript";
import {
  defaultExtras,
  extrasProblems,
  firewallScript,
  hotspotScript,
  itemsScript,
  systemScript,
  vpnScript,
  type ExtraSettings,
  type Item,
  type ItemKind,
} from "./advancedScript";
import { canUse } from "@/components/dashboard/shared/features";
import { useMe } from "@/components/dashboard/shared/useMe";
import { AdvancedArea, BandwidthQueue, CudyApsCard, HotspotPppoe, WifiQuickSetup, type InnerTab } from "./extraSections";
import { ApplyConfirm, SettingsWarningGate, WarningBanner } from "./safetyGate";

const SUBTABS = [
  { id: "basic", label: "Basic Network", icon: Globe },
  { id: "security", label: "Security & Access", icon: Lock },
  { id: "dns", label: "DNS & Time", icon: Clock },
  { id: "wireless", label: "Wireless", icon: Wifi },
  { id: "bandwidth", label: "Bandwidth & Queue", icon: Zap },
  { id: "hotspot", label: "Hotspot & PPPoE", icon: LockOpen },
  { id: "advanced", label: "Advanced", icon: Settings },
] as const;
type SubTab = (typeof SUBTABS)[number]["id"];

type JobStatus = "queued" | "sent" | "ok" | "failed" | "expired";
const STATUS_TEXT: Record<JobStatus, string> = {
  queued: "Saved. The router applies it in a few seconds. You can leave this page.",
  sent: "Saved. The router is applying it now. You can leave this page.",
  ok: "Applied on the router.",
  failed: "The router reported a problem with one of the lines. Advanced → Commands shows what was sent.",
  expired: "Not sent: the router was offline too long. Save again when it is back.",
};

/** applied: the switches as last sent to the router, so Apply only changes what was changed here. */
type Saved = RouterSettings & { items: Item[]; extras: ExtraSettings; applied: Partial<ExtraSettings> };
const storageKey = (ip: string) => `hp-router-settings:${ip}`;

function mergeSaved(router: RouterInfo, saved: Partial<Saved> | null): Saved {
  const base: Saved = { ...defaultSettings(router), items: [], extras: defaultExtras(), applied: {} };
  if (!saved) return base;
  return {
    ...base,
    ...saved,
    services: { ...base.services, ...(saved.services ?? {}) },
    extras: { ...base.extras, ...(saved.extras ?? {}), ipsecSecret: "" },
    items: Array.isArray(saved.items) ? saved.items : [],
    applied: saved.applied ?? {},
    adminPassword: "",
  };
}

/** A quick first draw from this browser; the copy saved on the server replaces it once loaded. */
function loadSaved(router: RouterInfo): Saved {
  if (typeof window === "undefined") return mergeSaved(router, null);
  try {
    return mergeSaved(router, JSON.parse(tabStore().getItem(storageKey(router.ip)) ?? "null") as Partial<Saved> | null);
  } catch {
    return mergeSaved(router, null);
  }
}

/** Router settings live on the server (admin only), one entry per router, so every device sees the same. */
const SERVER_KEY = "routerSettings";

async function readServerCopy(): Promise<Record<string, Partial<Saved>>> {
  const response = await fetch(`/api/state/${SERVER_KEY}`, { cache: "no-store" }).catch(() => null);
  if (!response?.ok) return {};
  const doc = (await response.json().catch(() => ({}))) as { value?: unknown };
  return doc.value && typeof doc.value === "object" && !Array.isArray(doc.value) ? (doc.value as Record<string, Partial<Saved>>) : {};
}

/** Which list kinds each Apply sends. */
const SECTION_KINDS: Record<string, ItemKind[]> = {
  bandwidth: ["simple-queue", "queue-tree", "pcq"],
  fw: ["address", "mangle"],
  routes: ["route"],
  system: ["scheduler"],
  vpn: ["ppp-secret"],
  queues: ["queue-tree", "pcq"],
};

function PortPicker({
  ports,
  selected,
  taken,
  takenLabel,
  wan,
  onChange,
}: {
  ports: string[];
  selected: string[];
  taken: string[];
  takenLabel: string;
  wan: string;
  onChange: (next: string[]) => void;
}) {
  return (
    <div className="rounded-xl bg-soft-2 p-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {ports.map((p) => {
          const isWan = p === wan;
          const isTaken = taken.includes(p);
          const on = selected.includes(p);
          return (
            <label
              key={p}
              className={`flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm ${isWan || isTaken ? "border border-line bg-surface text-faint" : "cursor-pointer text-ink"}`}
            >
              <input
                type="checkbox"
                checked={on}
                disabled={isWan || isTaken}
                onChange={(e) => onChange(e.target.checked ? [...selected, p] : selected.filter((x) => x !== p))}
                className="h-4 w-4 accent-focus"
              />
              <span className="font-semibold">{p}</span>
              {isWan && <span className="text-xs">(internet)</span>}
              {!isWan && isTaken && <span className="text-xs">({takenLabel})</span>}
            </label>
          );
        })}
      </div>
      <p className="mt-2 text-xs text-muted">Selected: {selected.length ? [...selected].sort().join(", ") : "none"}</p>
    </div>
  );
}

// ---------- the sections ----------

type SectionProps = { s: RouterSettings; set: (patch: Partial<RouterSettings>) => void; errors: Record<string, string>; router: RouterInfo };

function BasicNetwork({ s, set, errors, router }: SectionProps) {
  const ports = portChoices(router);
  const hs = parseLanIp(s.hotspotIp);
  const cudy = canUse(useMe(), "tplink-cudy") || router.cudyAps?.enabled === true; // where it is already on it can still be switched off
  const lan = parseLanIp(s.lanIp);
  const currentPeak = useMemo<PeakChoice | null>(() => {
    const match = PEAK_PLANS.find((p) => p.lanIp.split("/")[1] === s.hotspotIp.split("/")[1]);
    return match?.id ?? null;
  }, [s.hotspotIp]);
  return (
    <div className="space-y-5">
      {cudy && <CudyApsCard router={router} />}
      <Card title="Internet (WAN)" help="The port your internet provider's cable or fibre goes into.">
        <p className="-mt-2 text-sm text-muted">Plug your ISP cable or fibre (SFP/SFP+) into this port. Any port is allowed.</p>
        <Field label="WAN port" error={errors.wanPort}>
          <select
            data-testid="rs-wan-port"
            value={s.wanPort}
            onChange={(e) => {
              const wan = e.target.value;
              set({ wanPort: wan, hotspotPorts: s.hotspotPorts.filter((p) => p !== wan), lanPorts: s.lanPorts.filter((p) => p !== wan) });
            }}
            className={inputClass}
          >
            {ports.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </Field>
        <div>
          <p className="text-sm font-semibold text-ink">Connection mode</p>
          <div className="mt-2 flex gap-5 text-sm">
            {(["dhcp", "static"] as const).map((mode) => (
              <label key={mode} className="inline-flex cursor-pointer items-center gap-2">
                <input type="radio" checked={s.wanMode === mode} onChange={() => set({ wanMode: mode })} className="accent-focus" />
                {mode === "dhcp" ? "DHCP (automatic)" : "Static IP"}
              </label>
            ))}
          </div>
        </div>
        {s.wanMode === "static" ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="WAN address" error={errors.wanStaticAddress} hint="From your internet provider, with the size, like 41.66.10.20/30.">
              <Text value={s.wanStaticAddress} onChange={(v) => set({ wanStaticAddress: v })} placeholder="41.66.10.20/30" />
            </Field>
            <Field label="Gateway" error={errors.wanStaticGateway}>
              <Text value={s.wanStaticGateway} onChange={(v) => set({ wanStaticGateway: v })} placeholder="41.66.10.21" />
            </Field>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <Tick checked={s.usePeerDns} onChange={(v) => set({ usePeerDns: v })} label="Use peer DNS" help="Use the DNS servers your internet provider hands out." />
            <Tick checked={s.usePeerNtp} onChange={(v) => set({ usePeerNtp: v })} label="Use peer NTP" help="Use the time server your internet provider hands out." />
          </div>
        )}
        <p className="rounded-xl border border-[#fde68a] bg-[#fffbeb] p-3 text-xs text-[#92400e]">
          A wrong WAN setting cuts the router off the internet, and it then cannot check in to undo it. Double-check before you apply.
        </p>
      </Card>

      <Card title="How many users at peak?">
        <HotspotSizingPanel
          peak={currentPeak ?? "200"}
          onPeak={(peak) => {
            const plan = planFor(peak);
            const [ip] = s.hotspotIp.split("/");
            set({ hotspotIp: `${ip || plan.lanIp.split("/")[0]}/${plan.lanIp.split("/")[1]}` });
          }}
        />
        <p className="text-xs text-muted">This picks the size of the hotspot network below. You can still type your own address.</p>
      </Card>

      <Card title="Bridge configuration" help="The captive portal network: every port and access point here gets the login page.">
        <Field label="Bridge name">
          <Text value={HOTSPOT_BRIDGE} disabled />
        </Field>
        <Field label="Bridge IP address" error={errors.hotspotIp} hint={"error" in hs ? undefined : `${hs.usableHosts.toLocaleString()} addresses for customers.`}>
          <Text testId="rs-hotspot-ip" value={s.hotspotIp} onChange={(v) => set({ hotspotIp: v })} placeholder="10.90.0.1/23" />
        </Field>
        <Field label="Captive portal ports" help="Plug access points or the guest switch here. The WAN port cannot be selected." error={errors.hotspotPorts}>
          <PortPicker ports={ports} selected={s.hotspotPorts} taken={s.lanPorts} takenLabel="LAN" wan={s.wanPort} onChange={(v) => set({ hotspotPorts: v })} />
        </Field>
      </Card>

      <Card title="DHCP server configuration">
        <Tick checked={s.hotspotDhcp} onChange={(v) => set({ hotspotDhcp: v })} label="Enable DHCP server" help="Hands out addresses to customers' phones and laptops." />
        <Field label="DHCP pool name">
          <Text value={HOTSPOT_POOL} disabled />
        </Field>
        <Field label="DHCP pool ranges" hint={<Synced>Auto-synced with the bridge network</Synced>}>
          <Text value={"error" in hs ? "" : `${hs.poolStart}-${hs.poolEnd}`} disabled />
        </Field>
        <Field label="Gateway" hint={<Synced>Auto-synced with the bridge IP</Synced>}>
          <Text value={"error" in hs ? "" : hs.ip} disabled />
        </Field>
        <Field label="DNS servers" error={errors.hotspotDns} hint="Leave empty so customers use the router. That keeps the login page address working.">
          <Text value={s.hotspotDns} onChange={(v) => set({ hotspotDns: v })} placeholder="e.g., 8.8.8.8,4.2.2.2" />
        </Field>
      </Card>

      <Card title="Firewall NAT rule (masquerade)">
        <p className="rounded-xl border border-tint-line bg-tint p-3 text-xs text-link">
          <b>Note:</b> The NAT masquerade rule lets devices on the bridge reach the internet. HotspotPro shares the internet through the WAN port, so every network
          on the router is covered and it follows the bridge automatically.
        </p>
        <Field label="Source address (network)" hint={<Synced>Auto-synced with the bridge network</Synced>}>
          <Text value={"error" in hs ? "" : hs.network} disabled />
        </Field>
      </Card>

      <Card title="LAN bridge configuration" help="Ports here get normal internet with no login: for your office computer, CCTV or a staff network.">
        <Field label="LAN bridge name">
          <Text value={LAN_BRIDGE} disabled />
        </Field>
        <Field label="LAN bridge IP address" error={errors.lanIp}>
          <Text testId="rs-lan-ip" value={s.lanIp} onChange={(v) => set({ lanIp: v })} placeholder="192.168.88.1/24" />
        </Field>
        <Field label="LAN ports (no login)" help="Ports already on the captive portal are greyed out. Untick one there first.">
          <PortPicker ports={ports} selected={s.lanPorts} taken={s.hotspotPorts} takenLabel="captive portal" wan={s.wanPort} onChange={(v) => set({ lanPorts: v })} />
        </Field>
      </Card>

      <Card title="LAN DHCP server configuration">
        <Tick checked={s.lanDhcp} onChange={(v) => set({ lanDhcp: v })} label="Enable LAN DHCP server" />
        <Field label="LAN DHCP pool name">
          <Text value={LAN_POOL} disabled />
        </Field>
        <Field label="LAN DHCP pool ranges" hint={<Synced>Auto-synced with the LAN bridge network</Synced>}>
          <Text value={"error" in lan ? "" : `${lan.poolStart}-${lan.poolEnd}`} disabled />
        </Field>
        <Field label="Gateway" hint={<Synced>Auto-synced with the LAN bridge IP</Synced>}>
          <Text value={"error" in lan ? "" : lan.ip} disabled />
        </Field>
        <Field label="DNS servers" error={errors.lanDns}>
          <Text value={s.lanDns} onChange={(v) => set({ lanDns: v })} placeholder="e.g., 192.168.88.1,8.8.8.8,1.1.1.1" />
        </Field>
      </Card>
    </div>
  );
}

function SecurityAccess({ s, set, errors }: SectionProps) {
  const setService = (key: ServiceKey, patch: Partial<RouterSettings["services"][ServiceKey]>) =>
    set({ services: { ...s.services, [key]: { ...s.services[key], ...patch } } });
  const big: ServiceKey[] = ["api", "api-ssl"];
  const small: ServiceKey[] = ["ssh", "telnet", "ftp", "winbox", "www", "www-ssl"];
  return (
    <div className="space-y-5">
      <Card title="Service access configuration" help="The ways into the router. Turn off what you do not use.">
        {big.map((key) => {
          const svc = s.services[key];
          return (
            <div key={key} className="rounded-xl border border-line bg-soft-2 p-4">
              <div className="flex items-center justify-between">
                <Tick checked={key === "api" ? true : svc.enabled} disabled={key === "api"} onChange={(v) => setService(key, { enabled: v })} label={`${SERVICE_LABELS[key]}${key === "api" ? " (required)" : ""}`} help={SERVICE_HELP[key]} />
                {key === "api" && <span className="text-xs font-bold text-[#b91c1c]">REQUIRED</span>}
              </div>
              <div className="mt-3 grid gap-4 sm:grid-cols-2">
                <Field label="Port">
                  <Text value={svc.port} onChange={(v) => setService(key, { port: v })} />
                </Field>
                <Field label="Allowed IPs (optional)" hint="Leave empty to keep the router's current rule." error={errors[`svc-${key}`]}>
                  <Text value={svc.allowed} onChange={(v) => setService(key, { allowed: v })} placeholder="e.g., 192.168.1.0/24, 10.0.0.0/8" />
                </Field>
              </div>
            </div>
          );
        })}
        <div className="grid gap-3 sm:grid-cols-2">
          {small.map((key) => {
            const svc = s.services[key];
            return (
              <div key={key} className="rounded-xl border border-line bg-soft-2 p-3">
                <Tick checked={svc.enabled} onChange={(v) => setService(key, { enabled: v })} label={SERVICE_LABELS[key]} help={SERVICE_HELP[key]} />
                <div className="mt-2">
                  <Text value={svc.port} onChange={(v) => setService(key, { port: v })} />
                </div>
                {errors[`svc-${key}`] && <p className="mt-1 text-xs font-semibold text-[#b91c1c]">{errors[`svc-${key}`]}</p>}
                {key === "winbox" && !svc.enabled && <p className="mt-1 text-xs text-[#92400e]">Remote WinBox from HotspotPro stops working while this is off.</p>}
              </div>
            );
          })}
        </div>
      </Card>

      <Card title="Access control" help="Which addresses may open SSH, Telnet, FTP, WinBox and WebFig.">
        <Field label="Allowed management IPs" error={errors.managementIps} hint="Leave empty to keep the router's current rules. Use CIDR for networks (for example /24).">
          <Text value={s.managementIps} onChange={(v) => set({ managementIps: v })} placeholder="e.g., 192.168.1.0/24, 10.0.0.1/32" />
        </Field>
        <Tick
          checked={s.blockUnwanted}
          onChange={(v) => set({ blockUnwanted: v })}
          label="Block unwanted connections"
          help="Drops new connections from the internet to the router. Replies, ping, your inside networks and WinBox stay allowed."
        />
      </Card>

      <Card title="Admin user management" help="The login you use in WinBox or WebFig.">
        <Field label="Admin username" error={errors.adminUsername}>
          <Text value={s.adminUsername} onChange={(v) => set({ adminUsername: v })} />
        </Field>
        <Field label="New password" error={errors.adminPassword}>
          <Text type="password" testId="rs-admin-password" value={s.adminPassword} onChange={(v) => set({ adminPassword: v })} placeholder="Leave empty to keep the current password" />
        </Field>
        <p className="rounded-xl border border-tint-line bg-tint p-3 text-xs text-link">
          <b>Note:</b> Changing the admin password does not affect the &apos;hotspotpro&apos; user, which HotspotPro uses to manage the router.
        </p>
      </Card>
    </div>
  );
}

function DnsTime({ s, set, errors }: SectionProps) {
  const pairs: [keyof RouterSettings, string, string][] = [
    ["cacheSize", "Cache size (KiB)", "How much memory the router uses to remember DNS answers."],
    ["cacheMaxTtl", "Cache max TTL", "The longest an answer is remembered, like 1w."],
    ["queryServerTimeout", "Query server timeout", "How long to wait for one DNS server."],
    ["queryTotalTimeout", "Query total timeout", "How long to wait in total before giving up."],
    ["maxUdpPacketSize", "Max UDP packet size", "Largest DNS packet the router accepts."],
    ["maxConcurrentQueries", "Max concurrent queries", "DNS questions handled at the same time."],
    ["maxConcurrentTcp", "Max concurrent TCP sessions", "DNS over TCP sessions at the same time."],
  ];
  return (
    <div className="space-y-5">
      <Card title="DNS configuration" help="Where the router looks up website names.">
        <Field label="DNS servers" error={errors.dnsServers} hint="Primary and secondary DNS server addresses, separated by commas. Customers ask the router, and the router asks these.">
          <Text testId="rs-dns-servers" value={s.dnsServers} onChange={(v) => set({ dnsServers: v })} placeholder="8.8.8.8,1.1.1.1" />
        </Field>
        <Tick checked={s.allowRemoteRequests} onChange={(v) => set({ allowRemoteRequests: v })} label="Allow remote requests" help="Lets customers use the router as their DNS. Needed for the login page address." />
        {!s.allowRemoteRequests && <p className="text-xs text-[#92400e]">With this off, customers&apos; phones may not open the login page.</p>}
        <div className="grid gap-4 sm:grid-cols-2">
          {pairs.map(([key, label, help]) => (
            <Field key={key} label={label} help={help} error={errors[key]}>
              <Text value={String(s[key])} onChange={(v) => set({ [key]: v } as Partial<RouterSettings>)} />
            </Field>
          ))}
        </div>
      </Card>

      <Card title="Network Time Protocol (NTP) configuration" help="Keeps the router's clock right, so vouchers expire on time.">
        <Tick checked={s.ntpEnabled} onChange={(v) => set({ ntpEnabled: v })} label="Enable NTP client" />
        <Field label="Primary NTP server" error={errors.ntpPrimary}>
          <Text value={s.ntpPrimary} onChange={(v) => set({ ntpPrimary: v })} disabled={!s.ntpEnabled} />
        </Field>
        <Field label="Secondary NTP server" error={errors.ntpSecondary}>
          <Text value={s.ntpSecondary} onChange={(v) => set({ ntpSecondary: v })} disabled={!s.ntpEnabled} />
        </Field>
      </Card>

      <Card title="Timezone configuration">
        <Tick checked={s.timezoneAuto} onChange={(v) => set({ timezoneAuto: v })} label="Auto-detect timezone" help="The router guesses the time zone from its internet address." />
        <Field label="Timezone name" error={errors.timezone} hint="Use IANA time zone names, for example Africa/Accra, Africa/Lagos, Europe/London.">
          <Text value={s.timezone} onChange={(v) => set({ timezone: v })} disabled={s.timezoneAuto} />
        </Field>
      </Card>
    </div>
  );
}

// ---------- the tab ----------

export function RouterSettingsTab({ router }: { router: RouterInfo }) {
  const { updateRouterDetails, startRouterTask, showToast } = useDashboard();
  const [sub, setSub] = useState<SubTab>("basic");
  const [inner, setInner] = useState<InnerTab>("fw");
  // Saved values for this router (from this browser). The tab only renders after a click, so there is no server render to match.
  const [s, setS] = useState<Saved>(() => loadSaved(router));
  // What was last saved (loaded or applied), so Discard can put everything back.
  const [savedSnap, setSavedSnap] = useState<Saved>(() => loadSaved(router));

  // The server copy wins, so the settings are the same on every computer and phone.
  useEffect(() => {
    let stop = false;
    void readServerCopy().then((all) => {
      const saved = all[router.ip];
      if (!stop && saved) {
        setS(mergeSaved(router, saved));
        setSavedSnap(mergeSaved(router, saved));
      }
    });
    return () => {
      stop = true;
    };
    // Only when the router changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router.ip]);
  const [showErrors, setShowErrors] = useState(false);
  const [sending, setSending] = useState(false);
  const [live, setLive] = useState(true);
  const [message, setMessage] = useState("");
  const [jobId, setJobId] = useState<string | null>(null);
  const [jobStatus, setJobStatus] = useState<JobStatus | null>(null);
  // Every time the tab opens, the warning comes first.
  const [acknowledged, setAcknowledged] = useState(false);
  const [confirming, setConfirming] = useState<{ section: string; script: string } | null>(null);

  const set = useCallback((patch: Partial<RouterSettings>) => setS((current) => ({ ...current, ...patch })), []);
  const setX = useCallback((patch: Partial<ExtraSettings>) => setS((current) => ({ ...current, extras: { ...current.extras, ...patch } })), []);
  const setItems = useCallback((items: Item[]) => setS((current) => ({ ...current, items })), []);

  // The section the Apply button sends. Wireless and the Commands box have their own buttons.
  const section: string | null = sub === "advanced" ? (inner === "commands" ? null : inner) : sub === "wireless" ? null : sub;

  const errors = useMemo(() => {
    if (section === "basic" || section === "security" || section === "dns") return problems(s, section);
    if (section) return extrasProblems(s.extras, section, s.applied);
    return {};
  }, [s, section]);
  const shownErrors = showErrors ? errors : {};

  useEffect(() => {
    if (!jobId || jobStatus === "ok" || jobStatus === "failed" || jobStatus === "expired") return;
    const timer = setInterval(async () => {
      const response = await fetch(`/api/routers/jobs?ip=${encodeURIComponent(router.ip)}`, { cache: "no-store" }).catch(() => null);
      if (!response?.ok) return;
      const data = (await response.json()) as { jobs: { id: string; status: JobStatus }[]; live?: boolean };
      setLive(data.live !== false);
      const job = data.jobs.find((j) => j.id === jobId);
      if (job) setJobStatus(job.status);
    }, 1500);
    return () => clearInterval(timer);
  }, [jobId, jobStatus, router.ip]);

  function buildScript(name: string): string {
    const items = itemsScript(s.items, SECTION_KINDS[name] ?? []);
    const x = s.extras;
    const lines =
      name === "basic"
        ? [basicScript(s)]
        : name === "security"
          ? [securityScript(s)]
          : name === "dns"
            ? [dnsScript(s)]
            : name === "hotspot"
              ? hotspotScript(x)
              : name === "fw"
                ? [...firewallScript(x), ...items]
                : name === "system"
                  ? [...systemScript(x, s.applied), ...items]
                  : // The VPN profile must exist before the logins that use it.
                    name === "vpn"
                    ? [...vpnScript(x, s.applied), ...items]
                    : items;
    return lines.join("\n");
  }

  async function apply() {
    if (!section) return;
    setMessage("");
    if (Object.keys(errors).length > 0) {
      setShowErrors(true);
      setMessage("Fix the fields marked in red first.");
      return;
    }
    setShowErrors(false);
    const script = buildScript(section).trim();
    if (!script) {
      setMessage("Nothing new to send. Add something to the list first.");
      return;
    }
    // Every change goes through the "are you sure" box first.
    setConfirming({ section, script });
  }

  async function send(section: string, script: string) {
    setConfirming(null);
    setJobId(null);
    setJobStatus(null);
    setSending(true);
    // Sent items are now on the router; removed ones are gone. Passwords are never kept in the browser.
    const kinds = SECTION_KINDS[section] ?? [];
    const items = s.items
      .filter((i) => !(kinds.includes(i.kind) && i.state === "remove"))
      .map((i) => (kinds.includes(i.kind) && i.state === "pending" ? { ...i, state: "sent" as const, f: i.f.password ? { ...i.f, password: "" } : i.f } : i));
    const next: Saved = { ...s, items, adminPassword: "", extras: { ...s.extras, ipsecSecret: "" }, applied: { ...s.extras, ipsecSecret: "" } };
    // Shown as saved at once. If the server did not take it, what was typed comes back.
    const beforeSnap = savedSnap;
    setS(next);
    setSavedSnap(next);
    const result = await saveToRouter(router.ip, { script });
    setSending(false);
    if (!result.ok) {
      setS((now) => (now === next ? s : now));
      setSavedSnap(beforeSnap);
      setMessage(result.message);
      showToast(`Router settings were NOT saved. ${result.message}`);
      return;
    }
    const { adminPassword: _p, ...keep } = next;
    void _p;
    const stored = { ...keep, extras: { ...next.extras, ipsecSecret: "" } };
    tabStore().setItem(storageKey(router.ip), JSON.stringify(stored));
    void saveSettingEntry(SERVER_KEY, router.ip, stored);
    if (section === "security" && s.adminPassword && s.adminUsername === "admin") {
      updateRouterDetails(router.ip, { adminPasswordSetAt: new Date().toISOString() });
    }
    if (section === "basic") {
      // Reprovision rebuilds from the router record, so it must hold the new network and WAN port.
      const hs = parseLanIp(s.hotspotIp);
      // The first change keeps the original network, so "Reset to default configuration" can go back to it.
      const defaultSetup = router.defaultSetup ?? {
        hotspotNetwork: router.hotspotNetwork,
        hotspotGatewayIp: router.hotspotGatewayIp,
        wanInterface: router.wanInterface || "ether1",
      };
      if (!("error" in hs)) updateRouterDetails(router.ip, { hotspotNetwork: hs.network, hotspotGatewayIp: hs.ip, wanInterface: s.wanPort, defaultSetup });
    }
    setLive(result.live);
    setJobId(result.jobId);
    setJobStatus("queued");
    showToast(savedText("Router settings", router.name.split(" (")[0], result.live));
  }

  const reset = () => {
    setShowErrors(false);
    setMessage("");
  };

  if (!acknowledged) return <SettingsWarningGate routerName={router.name} onContinue={() => setAcknowledged(true)} />;

  return (
    <div data-testid="router-settings" className="space-y-5">
      <WarningBanner />
      <div data-testid="reset-defaults-card" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface px-5 py-4">
        <div className="max-w-2xl">
          <p className="text-sm font-bold text-ink">Something stopped working after a change?</p>
          <p className="text-xs text-muted">
            Reset to default configuration removes everything changed or added here and runs HotspotPro&apos;s default setup again, so the hotspot works as it did when the
            router was added.
          </p>
        </div>
        <button
          type="button"
          data-testid="reset-defaults"
          onClick={() => startRouterTask("reset-defaults", router.ip)}
          className="inline-flex items-center gap-2 rounded-xl border border-[#b91c1c] px-4 py-2.5 text-sm font-bold text-[#b91c1c] hover:bg-[#fef2f2]"
        >
          <RotateCcw size={15} /> Reset to default configuration
        </button>
      </div>
      {confirming && (
        <ApplyConfirm section={confirming.section} onCancel={() => setConfirming(null)} onConfirm={() => void send(confirming.section, confirming.script)} />
      )}
      <nav className="grid grid-cols-2 gap-1 rounded-2xl border border-line bg-soft-2 p-1 sm:grid-cols-4 xl:grid-cols-7">
        {SUBTABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            data-testid={`rs-tab-${id}`}
            onClick={() => {
              setSub(id);
              reset();
            }}
            className={`flex flex-col items-center gap-1 rounded-xl px-2 py-2.5 text-xs font-semibold transition ${
              sub === id ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink"
            }`}
          >
            <Icon size={16} />
            {label}
          </button>
        ))}
      </nav>

      {sub === "basic" && <BasicNetwork s={s} set={set} errors={shownErrors} router={router} />}
      {sub === "security" && <SecurityAccess s={s} set={set} errors={shownErrors} router={router} />}
      {sub === "dns" && <DnsTime s={s} set={set} errors={shownErrors} router={router} />}
      {sub === "wireless" && (
        <div className="space-y-5">
          <WifiQuickSetup router={router} />
          <RouterWifiCard router={router} note="The router's own Wi-Fi joins the captive portal, so customers get the login page." />
        </div>
      )}
      {sub === "bandwidth" && <BandwidthQueue items={s.items} setItems={setItems} />}
      {sub === "hotspot" && <HotspotPppoe router={router} x={s.extras} setX={setX} errors={shownErrors} />}
      {sub === "advanced" && (
        <AdvancedArea
          router={router}
          inner={inner}
          setInner={(t) => {
            setInner(t);
            reset();
          }}
          items={s.items}
          setItems={setItems}
          x={s.extras}
          setX={setX}
          errors={shownErrors}
        />
      )}

      {section && (
        <div className="sticky bottom-3 z-10 flex flex-wrap items-center justify-end gap-3 rounded-2xl border border-line bg-white/95 p-3 shadow-[0_8px_30px_rgba(0,0,0,0.08)] backdrop-blur">
          {message && <p className="mr-auto text-sm font-semibold text-[#b91c1c]">{message}</p>}
          {!message && sending && <p className="mr-auto text-sm font-semibold text-ink-2">Saving. You can leave this page.</p>}
          {!message && jobStatus && (
            <p data-testid="rs-status" className={`mr-auto text-sm font-semibold ${jobStatus === "failed" ? "text-[#b91c1c]" : jobStatus === "ok" ? "text-[#15803d]" : "text-ink-2"}`}>
              {jobStatus === "queued" && !live ? "Saved. The router is off now and gets it when it is back on. You can leave this page." : STATUS_TEXT[jobStatus]}
            </p>
          )}
          <button
            type="button"
            data-testid="rs-discard"
            disabled={JSON.stringify(s) === JSON.stringify(savedSnap)}
            onClick={() => {
              setS(savedSnap);
              setShowErrors(false);
              setMessage("");
            }}
            className="inline-flex items-center gap-2 rounded-xl border border-line-strong px-4 py-2.5 text-sm font-semibold text-ink-2 hover:bg-soft-2 disabled:opacity-40"
          >
            Discard changes
          </button>
          <button
            type="button"
            data-testid="rs-apply"
            onClick={apply}
            className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-bold text-on-primary hover:bg-primary-hover disabled:opacity-50"
          >
            <Check size={15} /> Save settings
          </button>
        </div>
      )}
    </div>
  );
}
