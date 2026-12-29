// Disconnect / Reconnect for a whole router (cut and restore its internet).
//
// The switch is the router's `disconnected` flag (saved with the router list; the
// Disconnect / Reconnect actions set it).
// It is enforced in two places:
//   1. On the router: the setup script puts three firewall rules named
//      "HotspotPro internet off" in the RAW table (disabled), and a scheduler
//      that every ~10 seconds downloads /api/provision/<token>/control — a tiny
//      script that ENABLES those rules when the router is disconnected (and signs
//      everyone out), or DISABLES them when it is connected. That download is also
//      the router's "I'm alive" signal: if it stops, the router has lost its
//      internet or power, and the app shows that in red.
//   2. At login: while a router is disconnected, RADIUS refuses new logins from it.
//
// If the server can't be reached, the router keeps whatever state it had last.

import { OLD_SITE_ADDRESS, SITE_ADDRESS } from "./siteAddress";
import { randomInt } from "node:crypto";
import { apPingLine } from "./apWatch";
import { blockCheckLine } from "./siteBlock";
import { localMinutes, region } from "./region";
import { deviceRememberRos, tetheringLines } from "./hotspotPolicy";
import { walledGardenHostLine, walledGardenHttpsLines } from "./hotspotEnsure";
import { SILENT_MS, beatOf, currentTenantId, getState, setState, takeQueuedJobs, nasKeyOf, outageLogOf, outageOf, recordBeat, usageSnapshot, noteVoucherPresence } from "./store";
import { routerForNas } from "./routerUsage";
import { routerLocked } from "./accessGate";
import { allowedMacs } from "./networkMap";
import { gatewayInUse, isLoginGateway } from "./cloudGateway";
import { forgetLocalUsers, localUserLines, packageProfileLines, portalPushCodes, portalPushLines } from "./localUsers";
import { earnLoyalty } from "./loyalty";
import { businessPhone, findPackageByName, findVoucher, list, noteLiveVouchers, packageSeconds, voucherLimitBy } from "./packages";
import { applyHtmlDirectoryRos, stampComment, removeForeignPageRos } from "./hotspotPages";
import { autoLoginCleanupLine, autoLoginFetchLines, latestTicketForToken, openTicketsForToken } from "./portalLogin";
import { everybodyLine, isAway, markServed } from "./fastPush";
import { mapFeatureOn } from "./networkMap";
import { networkMapLines } from "./networkMapScripts";
import { ipBindingLines, NOT_OURS } from "./ipBindings";
import { pppoeLines, pppoeReportLine } from "./pppoe";
import { pruneUsedUpVouchers } from "./prune";
import { CHECKIN_INTERVAL, HOTSPOT_IDLE, HOTSPOT_KEEPALIVE, SETUP_MARK, SETUP_VERSION, fastPushLines, siteReportLines, guardOptionalMenus, setupVersionMarkLines, accessGuardCommand, accessLockEnsureCommand, checkInBody, dnsNameApplyLines, hotspotReauthEnsureLines, loginDnsFromName, remoteWinboxLines } from "./routeros";
import { primaryWanInterface } from "./primaryWan";
import { type IspLink, lineReportLines, type LineState, multiWanLines } from "./multiWan";
import { bridgeWifiLines, ensureHotspotServerLines, ensureWifiOnHotspotBridgeLines, freeWifiEnsureLines, openSystemCaptivePortalLines, sealCaptivePortalLeakLines, ssidForRouter, wifiApplyLines, wifiOffLines, wifiOnLines } from "./wifiApply";
import { findRouterByToken, portalOrigin } from "./provision";
import { radiusCloudEnabled, radiusPorts, radiusPublicHost, radiusSecret } from "./radius";
import { syncWinboxRelay, winboxRelayAddress } from "./winboxRelay";
import { flowPort, flowTargetHost, siteTrackingEnabled } from "./siteUsage";

export const SWITCH_COMMENT = "HotspotPro internet off";
const ACCESS_LOCK = "HotspotPro access lock";
type Row = {
  ip: string;
  /** "Existing Router": added without taking it over (its own setup and users are kept). */
  routerType?: string;
  /** Wi-Fi switched on/off from the site (missing = on) and the optional Wi-Fi password. */
  wifiEnabled?: boolean;
  wifiPassword?: string;
  name: string;
  disconnected?: boolean;
  paused?: boolean;
  provisioningToken?: string;
  hotspotEnabled?: boolean;
  /** Everyone on the hotspot bridge gets internet without a voucher. */
  freeWifiEnabled?: boolean;
  /** Epoch ms when free WiFi auto-turns off (optional timed free). */
  freeWifiUntilMs?: number | null;
  wanAddress?: string | null;
  wanInterface?: string;
  loginMode?: "cloud" | "local";
  remoteAccessEnabled?: boolean;
  remoteAccessHold?: boolean;
  adminFromWan?: boolean;
  dnsName?: string;
  hotspotDnsServers?: string;
  multiWanMode?: string;
  ispLinks?: IspLink[];
  managementPort?: string;
  siteId?: string | null;
  provisioningStatus?: string;
  /** Cudy (or other) access points on the hotspot bridge: kept bypassed by MAC so they stay online. */
  cudyAps?: { enabled?: boolean; macs?: string[] };
  /** Ports taken out of the hotspot for a while (free internet, no login), e.g. to set up an AP in its cloud. */
  openPorts?: { port: string; untilMs?: number | null; schedule?: { from: string; to: string } | null }[];
  hotspotNetwork?: string;
  hotspotGatewayIp?: string;
  /** Daily backup on the router (missing = on) and its time, HH:MM in the business's time zone. */
  autoBackup?: boolean;
  backupTime?: string;
  /** Pause internet: the LAN bridge (no-login ports) and single ports / Wi-Fi radios. The router stays reachable. */
  pauseLan?: boolean;
  pausedPorts?: string[];
};

function managementLines(token: string): string[] {
  const value = getState("routers")?.value;
  if (!Array.isArray(value)) return [];
  const row = (value as Record<string, unknown>[]).find((item) => item?.provisioningToken === token);
  if (!row) return [];
  let password = typeof row.apiPassword === "string" && /^[A-Za-z0-9]{12,32}$/.test(row.apiPassword) ? row.apiPassword : "";
  if (!password) {
    const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
    password = "";
    for (let i = 0; i < 16; i++) password += alphabet[randomInt(alphabet.length)];
    row.apiUsername = "hotspotpro";
    row.apiPassword = password;
    row.port = 8728;
    setState("routers", value, "router");
  }
  return [
    `:do { :if ([:len [/user find where name=hotspotpro]] = 0) do={ /user add name=hotspotpro group=full password="${password}" comment="HotspotPro" } } on-error={ }`,
    `:do { /ip service set api port=8728 available-from=192.168.88.0/24 disabled=no } on-error={ }`,
  ];
}

function freeWifiActive(router: Row, now = Date.now()): boolean {
  if (!router.freeWifiEnabled) return false;
  if (typeof router.freeWifiUntilMs === "number" && router.freeWifiUntilMs > 0 && now >= router.freeWifiUntilMs) {
    return false;
  }
  return true;
}

/** Expire timed free WiFi on the saved router row when the clock runs out. */
function expireFreeWifiIfNeeded(token: string, router: Row, now = Date.now()) {
  if (!router.freeWifiEnabled) return router;
  if (typeof router.freeWifiUntilMs !== "number" || router.freeWifiUntilMs <= 0 || now < router.freeWifiUntilMs) {
    return router;
  }
  const value = getState("routers")?.value;
  if (!Array.isArray(value)) return { ...router, freeWifiEnabled: false, freeWifiUntilMs: null };
  let nextRow = router;
  const next = (value as Row[]).map((row) => {
    if (!row || row.provisioningToken !== token) return row;
    nextRow = { ...row, freeWifiEnabled: false, freeWifiUntilMs: null };
    return nextRow;
  });
  setState("routers", next, "router");
  return nextRow;
}

export const AP_BINDING_COMMENT = "HotspotPro AP";

/** The router keeps a backup of itself every day (hotspotpro-auto.backup), unless switched off for it. */
export function backupLines(router: Row): string[] {
  if (router.autoBackup === false) return [`:do { /system scheduler remove [find where name=hotspotpro-backup] } on-error={ }`];
  const time = /^([01]\d|2[0-3]):[0-5]\d$/.test(router.backupTime ?? "") ? `${router.backupTime}:00` : "02:00:00";
  return [
    `:do { :if ([:len [/system scheduler find where name=hotspotpro-backup]] = 0) do={ /system scheduler add name=hotspotpro-backup start-time=${time} interval=1d on-event="/system backup save name=hotspotpro-auto dont-encrypt=yes" comment="HotspotPro automatic backup" } else={ /system scheduler set [find where name=hotspotpro-backup] start-time=${time} interval=1d } } on-error={ }`,
  ];
}
export const OPEN_PORT_COMMENT = "HotspotPro open port";
export const PAUSE_LAN_COMMENT = "HotspotPro paused LAN";
export const PAUSE_PORT_COMMENT = "HotspotPro paused port";

/**
 * Pause internet for the LAN bridge and for single ports (Pause internet page). Devices keep their address
 * and can still reach the router (DHCP, DNS, the login page); only the way out to the internet is stopped.
 *  - LAN bridge: RAW rules on hotspotpro-admin, like the hotspot pause.
 *  - A port or Wi-Fi radio: bridge filter rules on that port. Traffic to the router's own addresses and
 *    DHCP is allowed; every other IP packet from that port is dropped.
 */
export function pauseLines(router: Row): string[] {
  const lan = !!router.pauseLan;
  const ports = [...new Set((router.pausedPorts ?? []).filter((p) => /^(ether|sfp|sfp-sfpplus|combo|wifi|wlan)[0-9]{1,2}$/.test(p)))]
    .filter((p) => p !== (router.wanInterface || "ether1"))
    .slice(0, 24);
  const lines = [
    `:do { :if ([:len [/ip firewall raw find where comment="${PAUSE_LAN_COMMENT}"]] = 0) do={ /ip firewall raw add chain=prerouting in-interface=hotspotpro-admin action=accept dst-address-type=local comment="${PAUSE_LAN_COMMENT}" disabled=yes; /ip firewall raw add chain=prerouting in-interface=hotspotpro-admin action=accept dst-address-type=broadcast comment="${PAUSE_LAN_COMMENT}" disabled=yes; /ip firewall raw add chain=prerouting in-interface=hotspotpro-admin action=drop comment="${PAUSE_LAN_COMMENT}" disabled=yes } } on-error={ }`,
    `:do { /ip firewall raw ${lan ? "enable" : "disable"} [find where comment="${PAUSE_LAN_COMMENT}"] } on-error={ }`,
  ];
  const gateways = [router.hotspotGatewayIp, "192.168.88.1", "192.168.77.1", "192.168.78.1", "255.255.255.255"].filter(
    (g, i, all): g is string => !!g && /^(\d{1,3}\.){3}\d{1,3}$/.test(g) && all.indexOf(g) === i,
  );
  const want = `,${ports.join(",")},`;
  // Ports no longer paused lose their rules.
  lines.push(
    `:do { :foreach f in=[/interface bridge filter find where comment~"^${PAUSE_PORT_COMMENT}"] do={ :local c [/interface bridge filter get $f comment]; :local n [:pick $c [:len "${PAUSE_PORT_COMMENT} "] [:len $c]]; :if ([:typeof [:find "${want}" ("," . $n . ",")]] = "nil") do={ /interface bridge filter remove $f } } } on-error={ }`,
  );
  for (const port of ports) {
    const tag = `${PAUSE_PORT_COMMENT} ${port}`;
    const allow = gateways.map((g) => `/interface bridge filter add chain=input in-interface=${port} mac-protocol=ip dst-address=${g}/32 action=accept comment="${tag}"`);
    lines.push(
      `:do { :if ([:len [/interface bridge filter find where comment="${tag}"]] = 0) do={ /interface bridge filter add chain=input in-interface=${port} mac-protocol=ip ip-protocol=udp dst-port=67 action=accept comment="${tag}"; ${allow.join("; ")}; /interface bridge filter add chain=input in-interface=${port} mac-protocol=ip action=drop comment="${tag}"; /interface bridge filter add chain=forward in-interface=${port} mac-protocol=ip action=drop comment="${tag}"; :log info "HotspotPro: internet paused on ${port}" } } on-error={ }`,
    );
  }
  return lines;
}

/**
 * A daily open window in Ghana time (UTC, no daylight saving), e.g. 08:00–18:00. A window that ends
 * before it starts runs over midnight (22:00–06:00). No schedule means open all the time.
 */
export function inSchedule(schedule: { from: string; to: string } | null | undefined, now = Date.now()): boolean {
  if (!schedule) return true;
  const mins = (t: string) => {
    const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(t ?? "");
    return m ? Number(m[1]) * 60 + Number(m[2]) : null;
  };
  const from = mins(schedule.from);
  const to = mins(schedule.to);
  if (from === null || to === null || from === to) return false;
  const current = localMinutes(now, region().timezone);
  return from < to ? current >= from && current < to : current >= from || current < to;
}

/** The ports that are open (free, no login) right now: valid names, never the WAN port, not yet expired. */
export function activeOpenPorts(router: Row, now = Date.now()): string[] {
  const wan = (router.wanInterface || "ether1").trim();
  return [
    ...new Set(
      (router.openPorts ?? [])
        .filter((o) => o && /^(ether|sfp|sfp-sfpplus|combo)[0-9]{1,2}$/.test(o.port) && o.port !== wan && (!o.untilMs || o.untilMs > now) && inSchedule(o.schedule, now))
        .map((o) => o.port),
    ),
  ].slice(0, 16);
}

/**
 * Open ports: a port moved off the hotspot onto its own small network (hotspotpro-open, 192.168.77.0/24,
 * own DHCP) so whatever is plugged in gets internet without the login page — for example an AP that must
 * reach its maker's cloud (Ruijie, Cudy, TP-Link Omada) to be set up. When a port is closed again (or its
 * time runs out) it goes back onto the hotspot bridge.
 */
export function openPortLines(router: Row, now = Date.now()): string[] {
  const open = activeOpenPorts(router, now);
  const list = `,${open.join(",")},`;
  const back = `:do { :foreach b in=[/interface bridge port find where comment="${OPEN_PORT_COMMENT}"] do={ :local n [/interface bridge port get $b interface]; :if ([:typeof [:find "${list}" ("," . $n . ",")]] = "nil") do={ /interface bridge port set $b bridge=hotspotpro-bridge comment=""; :log info ("HotspotPro: port " . $n . " is back on the hotspot") } } } on-error={ }`;
  if (!open.length) {
    return [back, `:do { /ip dhcp-server disable [find where name=hotspotpro-open-dhcp] } on-error={ }`];
  }
  const net = (router.hotspotNetwork ?? "").startsWith("192.168.77.") ? "192.168.78" : "192.168.77";
  const ensure = `:do { :if ([:len [/interface bridge find where name=hotspotpro-open]] = 0) do={ /interface bridge add name=hotspotpro-open comment="HotspotPro open ports (no login)" }; :if ([:len [/ip address find where interface=hotspotpro-open]] = 0) do={ /ip address add address=${net}.1/24 interface=hotspotpro-open comment="HotspotPro open" }; :if ([:len [/ip pool find where name=hotspotpro-open-pool]] = 0) do={ /ip pool add name=hotspotpro-open-pool ranges=${net}.10-${net}.250 }; :if ([:len [/ip dhcp-server network find where address="${net}.0/24"]] = 0) do={ /ip dhcp-server network add address=${net}.0/24 gateway=${net}.1 dns-server=8.8.8.8,1.1.1.1 comment="HotspotPro open" }; :if ([:len [/ip dhcp-server find where name=hotspotpro-open-dhcp]] = 0) do={ /ip dhcp-server add name=hotspotpro-open-dhcp interface=hotspotpro-open address-pool=hotspotpro-open-pool disabled=no } else={ /ip dhcp-server enable [find where name=hotspotpro-open-dhcp] } } on-error={ }`;
  const move = open.map(
    (p) =>
      `:do { :local hpB ""; :do { :set hpB [/interface bridge port get [find where interface=${p}] bridge] } on-error={ }; :if ($hpB != "hotspotpro-open") do={ :if ([:len [/interface bridge port find where interface=${p}]] = 0) do={ /interface bridge port add bridge=hotspotpro-open interface=${p} comment="${OPEN_PORT_COMMENT}" } else={ /interface bridge port set [find where interface=${p}] bridge=hotspotpro-open comment="${OPEN_PORT_COMMENT}" }; :log info "HotspotPro: port ${p} is open (no login)" } } on-error={ }`,
  );
  return [back, ensure, ...move];
}

/**
 * Access points (Cudy and similar) plugged into the hotspot ports must not have to log in, or after a
 * power cut they cannot reach their controller and customers lose the login page. When switched on,
 * each listed MAC, and any DHCP client whose name contains "cudy", is kept as a bypassed binding.
 */
export function accessPointLines(router: Row): string[] {
  const ap = router.cudyAps;
  const named = ap?.enabled === true; // also anything calling itself "cudy"
  const list = [...(named ? (ap?.macs ?? []) : []), ...allowedMacs(router.ip)];
  if (!named && !list.length) return [`:do { /ip hotspot ip-binding remove [find where comment="${AP_BINDING_COMMENT}"] } on-error={ }`];
  const macs = [...new Set(list
    .map((m) => String(m).trim().toUpperCase().replace(/-/g, ":"))
    .filter((m) => /^([0-9A-F]{2}:){5}[0-9A-F]{2}$/.test(m))
  )].slice(0, 100);
  const keep = macs.map(
    (m) =>
      `:do { :if ([:len [/ip hotspot ip-binding find where mac-address=${m}]] = 0) do={ /ip hotspot ip-binding add mac-address=${m} type=bypassed comment="${AP_BINDING_COMMENT}" } } on-error={ }`,
  );
  const auto = `:do { :foreach l in=[/ip dhcp-server lease find where host-name~"[Cc][Uu][Dd][Yy]"] do={ :local m [/ip dhcp-server lease get $l mac-address]; :if ([:len $m] > 0 && [:len [/ip hotspot ip-binding find where mac-address=$m]] = 0) do={ /ip hotspot ip-binding add mac-address=$m type=bypassed comment="${AP_BINDING_COMMENT}" } } } on-error={ }`;
  // A MAC the owner took off the list loses its binding (auto-found Cudy APs are added back right after).
  const drop = macs.length
    ? `:do { :foreach b in=[/ip hotspot ip-binding find where comment="${AP_BINDING_COMMENT}"] do={ :local m [/ip hotspot ip-binding get $b mac-address]; :local h ""; :do { :set h [/ip dhcp-server lease get [find where mac-address=$m] host-name] } on-error={ }; :if ([:typeof [:find "${macs.join(",")}" $m]] = "nil" && [:typeof [:find [:tolower $h] "cudy"]] = "nil") do={ /ip hotspot ip-binding remove $b } } } on-error={ }`
    : `:do { :foreach b in=[/ip hotspot ip-binding find where comment="${AP_BINDING_COMMENT}"] do={ :local m [/ip hotspot ip-binding get $b mac-address]; :local h ""; :do { :set h [/ip dhcp-server lease get [find where mac-address=$m] host-name] } on-error={ }; :if ([:typeof [:find [:tolower $h] "cudy"]] = "nil") do={ /ip hotspot ip-binding remove $b } } } on-error={ }`;
  if (!named) {
    const others = `:do { :foreach b in=[/ip hotspot ip-binding find where comment="${AP_BINDING_COMMENT}"] do={ :local m [/ip hotspot ip-binding get $b mac-address]; :if ([:typeof [:find "${macs.join(",")}" $m]] = "nil") do={ /ip hotspot ip-binding remove $b } } } on-error={ }`;
    return [others, ...keep];
  }
  return [drop, ...keep, auto];
}

function hotspotLines(router: Row, freeWifi = false): string[] {
  if (router.hotspotEnabled === false) {
    return [`:do { /ip hotspot disable [find where name=hotspotpro] } on-error={ }`];
  }
  const free = freeWifi;
  const name = loginDnsFromName(router.name, router.dnsName);
  // Existing Router: added to HotspotPro without taking it over. Its own hotspot servers, bypass
  // bindings, NAT/DHCP and Wi-Fi stay as they were, so its users carry on. Vouchers and packages
  // still arrive as hotspot users / user profiles, which every hotspot server on the router uses.
  if (router.routerType === "Existing Router") {
    const keep = [
      ...ensureHotspotServerLines(name, true),
      ...freeWifiEnsureLines(free),
      // Existing Router: radios are only touched once the owner uses the Wi-Fi switch.
      ...(router.wifiEnabled === false ? wifiOffLines() : router.wifiEnabled === true ? wifiOnLines() : []),
    ];
    if (/^[a-z0-9][a-z0-9.-]{0,48}$/.test(name)) keep.push(...dnsNameApplyLines(router.name, router.dnsName));
    return keep;
  }
  const lines = [
    // If Servers is empty, create hotspotpro here — enable alone does nothing.
    ...ensureHotspotServerLines(name),
    // Bypass bindings skip the voucher page — clear them unless Free WiFi mode is on.
    // Access points the owner listed (Basic Network → Use Cudy access points) are kept.
    free
      ? `:do { /ip hotspot ip-binding remove [find where type=bypassed && comment!="HotspotPro free wifi" && comment!="${AP_BINDING_COMMENT}" && ${NOT_OURS}] } on-error={ }`
      : `:do { /ip hotspot ip-binding remove [find where type=bypassed && comment!="${AP_BINDING_COMMENT}" && ${NOT_OURS}] } on-error={ }`,
    ...accessPointLines(router),
    // html-directory must match where HotspotPro login.html lives, or phones get MikroTik's default page.
    `:do { ${applyHtmlDirectoryRos()} } on-error={ }`,
    // applyHtmlDirectoryRos already disables non-hotspotpro servers and enables hotspotpro.
    // A phone that uses 8.8.8.8 never hits the login page. Keep every customer DNS query on this router.
    `:do { :local a ""; :do { :set a [/ip address get [find where interface=hotspotpro-bridge comment="HotspotPro"] address] } on-error={ }; :if ([:len $a] > 0) do={ :local g [:pick $a 0 [:find $a "/"]]; /ip dhcp-server network set [find where comment="HotspotPro"] dns-server=$g gateway=$g } } on-error={ }`,
    // Close factory NAT / DHCP / IPv6 leaks and keep DNS hijack + hotspot on our bridge.
    ...sealCaptivePortalLeakLines(),
    // OS probes must hit Hotspot so Android/iOS/Windows open the system captive sheet.
    ...openSystemCaptivePortalLines({ keepFreeWifi: free }),
    // Full radio re-bind once per setup version, then a cheap every-check-in verify
    // (phones otherwise join Wi‑Fi with free internet / no captive portal).
    `:global hpBridged`,
    // Wi-Fi switched off on the site: radios stay off; nothing re-binds or re-enables them.
    ...(router.wifiEnabled === false
      ? wifiOffLines()
      : [
          // Switched back on from the site (or never off): radios on.
          ...wifiOnLines(),
          `:if ($hpBridged != "${SETUP_VERSION}") do={ ${bridgeWifiLines(router.wifiPassword || "").join("; ")}; :set hpBridged "${SETUP_VERSION}" }`,
          ...ensureWifiOnHotspotBridgeLines(router.wifiPassword || ""),
        ]),
    // Free WiFi for all APs/ports on hotspotpro-bridge (or restore voucher mode).
    // Ensure-only: the Free WiFi Off button job is what signs people out, never the check-in.
    ...freeWifiEnsureLines(free),
  ];
  if (/^[a-z0-9][a-z0-9.-]{0,48}$/.test(name)) {
    lines.push(...dnsNameApplyLines(router.name, router.dnsName));
  }
  const dns = (router.hotspotDnsServers || "").replace(/\s/g, "");
  if (/^(?:\d{1,3}\.){3}\d{1,3}(?:,(?:\d{1,3}\.){3}\d{1,3}){0,2}$/.test(dns)) {
    lines.push(`:do { /ip dns set allow-remote-requests=yes servers=${dns} } on-error={ }`);
  }
  return lines;
}

function rows(): Row[] {
  const value = getState("routers")?.value;
  return Array.isArray(value) ? (value as Row[]).filter((r) => r && typeof r.ip === "string") : [];
}

/** The site this router is on was switched off (site page -> Status): its routers give no internet. */
export function siteIsOff(router: { siteId?: string | null }): boolean {
  if (!router.siteId) return false;
  const sites = getState("businessLocations")?.value;
  return Array.isArray(sites) && sites.some((s: { id?: string; enabled?: boolean } | null) => s?.id === router.siteId && s?.enabled === false);
}

export function routerByToken(token: string): Row | null {
  return rows().find((r) => r.provisioningToken === token) ?? null;
}

/** The router (if we know it) that a RADIUS packet came from. */
export function radiusRouter(source: string, identifier: string | undefined, nasIp: string | undefined): Row | null {
  const list = rows();
  const { nasLinks } = usageSnapshot();
  const ip = routerForNas(nasKeyOf(source, identifier), { source, identifier, ip: nasIp, lastSeen: "" }, nasLinks, list);
  return (ip && list.find((r) => r.ip === ip)) || null;
}

const oneLine = (s: string) => s.replace(/[\r\n]/g, " ").replace(/[\\"$]/g, "");

/** Set /system identity to the dashboard name, only when it differs. */
function identityLines(name: string): string[] {
  const clean = oneLine(name || "").trim().slice(0, 64);
  if (!clean) return [];
  return [`:do { :if ([/system identity get name] != "${clean}") do={ /system identity set name="${clean}" } } on-error={ }`];
}

function pageFetch(origin: string, token: string, page: string, file: string) {
  const tls = origin.startsWith("https://") ? " check-certificate=no" : "";
  // A file left by reset-html is MikroTik's own page. Fetch will not overwrite it.
  return `:do { /file remove [find where name="${file}"] } on-error={ }; :do { /tool fetch url="${origin}/api/provision/${token}/${page}" dst-path=${file}${tls} } on-error={ }`;
}

const PORTAL_FILES = ["login.html", "rlogin.html", "alogin.html", "error.html", "logout.html", "redirect.html", "status.html", "md5.js", "hotspotpro.css"];

/**
 * Keep HotspotPro's portal pages on the router without ever leaving a gap.
 * - Up to date = the login, success and status pages carry this version's stamp (it is inside the file, so it
 *   survives reboots — the old global-variable stamp was lost on every power cut and made the router
 *   wipe and re-download all pages, serving MikroTik's default page meanwhile).
 * - Out of date: download over the old files first (no delete, so the portal never disappears);
 *   only if that did not take, delete the pages that are not ours and download again.
 */
function portalPagesLines(origin: string, token: string, keepOtherServers = false): string[] {
  const tls = origin.startsWith("https://") ? " check-certificate=no" : "";
  const stamp = stampComment(token);
  const fetchAll = (removeFirst: boolean) =>
    PORTAL_FILES.flatMap((page) =>
      // The normal pages, and the "-offline" set (plain voucher form) the router switches to when it
      // has no internet. A router without flash/ just fails the flash/ downloads, harmlessly.
      ["hotspot", "flash/hotspot", "hotspot-offline", "flash/hotspot-offline"].map((dir) => {
        const file = `${dir}/${page}`;
        const query = dir.endsWith("-offline") && page.endsWith(".html") ? "?offline=1" : "";
        const fetch = `:do { /tool fetch url="${origin}/api/provision/${token}/${page}${query}" dst-path="${file}"${tls} } on-error={ }`;
        return removeFirst ? `${page.endsWith(".html") ? removeForeignPageRos(file) : `:do { /file remove [find where name="${file}"] } on-error={ }`}; ${fetch}` : fetch;
      }),
    ).join("; ");
  // The pages a customer meets: login, and "Login successful" / "You are online" after it.
  const current = (flag: string, dir: string, list: string[]) =>
    `:set ${flag} true; :foreach hpP in={${list.map((p) => `"${p}"`).join(";")}} do={ :local hpT ""; :do { :set hpT [/file get [find where name=("${dir}/" . $hpP)] contents] } on-error={ }; :if ([:typeof [:find $hpT $hpSt]] != "num") do={ :set ${flag} false } }`;
  const seen = ["login.html", "rlogin.html", "alogin.html", "status.html"];
  const check = [
    `:set hpOk false`,
    `:local hpHot false; :local hpFl false; :local hpFlashHas false; :local hpOff false; :local hpFlOff false`,
    current("hpHot", "hotspot", seen),
    current("hpFl", "flash/hotspot", seen),
    current("hpOff", "hotspot-offline", ["login.html"]),
    current("hpFlOff", "flash/hotspot-offline", ["login.html"]),
    `:if ([:len [/file find where name="flash/hotspot/login.html"]] > 0) do={ :set hpFlashHas true }`,
    // A factory login.html left in flash would win, so flash must be ours too when it exists.
    // The offline set must be current too (in either place).
    `:if (($hpHot || $hpFl) && (!$hpFlashHas || $hpFl) && ($hpOff || $hpFlOff)) do={ :set hpOk true }`,
  ].join("; ");
  return [
    `:global hpLockState; :set hpLockState "open"`,
    `:do { :local hpSt "${stamp}"; :local hpOk false; :do { ${check} } on-error={ }; :if (!$hpOk) do={ :put "HotspotPro: updating the portal pages"; ${fetchAll(false)}; :delay 1s; :do { ${check} } on-error={ }; :if (!$hpOk) do={ ${fetchAll(true)}; :delay 1s }; ${applyHtmlDirectoryRos(keepOtherServers)} } } on-error={ :log warning "HotspotPro: portal page check failed" }`,
  ];
}

/** What a router downloads every 30 seconds. null = unknown token. */
/**
 * The router's own log (System → Log) for the Logs tab: each check-in sends the lines that are new since
 * the last one, up to 60 at a time, as "time<TAB>topics<TAB>message" per line. Log ids (*1A2F) only grow,
 * so the last one sent is kept in a global; after a reboot the router starts again from its fresh log.
 */
export function routerLogLine(origin: string, token: string, tls: string): string {
  return `:global hpLogLast; :if ([:typeof $hpLogLast] != "num") do={ :set hpLogLast 0 }; :do { :local hpBody ""; :local hpN 0; :local hpMax $hpLogLast; :foreach i in=[/log find] do={ :local hpId [:tonum ("0x" . [:pick $i 1 [:len $i]])]; :if ([:typeof $hpId] = "num" && $hpId > $hpLogLast && $hpN < 60) do={ :set hpBody ($hpBody . [/log get $i time] . "\\t" . [:tostr [/log get $i topics]] . "\\t" . [/log get $i message] . "\\n"); :set hpN ($hpN + 1); :set hpMax $hpId } }; :if ($hpN > 0) do={ /tool fetch url="${origin}/api/provision/${token}/logs" http-method=post http-header-field="Content-Type: text/plain" http-data=$hpBody keep-result=no${tls}; :set hpLogLast $hpMax } } on-error={ }`;
}

export function controlScript(token: string, origin?: string): string | null {
  return buildControl(token, origin)?.full() ?? null;
}

/** What decides whether a router is open, cut, paused, free or locked right now (some of it follows the clock). */
export function routerMode(router: Row): string {
  const off = !!router.disconnected || siteIsOff(router);
  const paused = !!router.paused && !off;
  return `${off ? "off" : paused ? "paused" : freeWifiActive(router) ? "free" : "on"}|${routerLocked(router.ip) ? "locked" : "open"}`;
}

export type ControlBuild = {
  /** Everything: puts right whatever is wrong on the router. */
  full: () => string;
  /** Only what can be different at every check-in: vouchers, logins, commands, reports. Null when everything is needed. */
  lean: (() => string) | null;
  /** The rest, as text. The same as last time = the router has it. */
  settled: string;
};

/** The lines a router needs at every check-in, even when nothing changed. */
function everyTimeLines(token: string, router: Row, origin?: string): string[] {
  const lines = [`:global hpMiss 0`];
  if (!origin) return lines;
  const tls = origin.startsWith("https://") ? " check-certificate=no" : "";
  lines.push(routerLogLine(origin, token, tls), everybodyLine(origin, token, tls));
  const apLine = apPingLine(origin, token, tls, String(router.ip ?? ""));
  if (apLine) lines.push(apLine);
  const dialled = pppoeReportLine(token, String(router.ip ?? ""), origin);
  if (dialled) lines.push(dialled);
  // Which internet line works: it counts the check-ins itself.
  lines.push(...lineReportLines(router.multiWanMode, router.ispLinks, router.managementPort || "", origin, token));
  // Remote access was switched on and the router has not sent its tunnel yet: ask every time.
  if (router.remoteAccessHold !== true && !(router as { wireguardConfig?: unknown }).wireguardConfig) {
    lines.push(...remoteWinboxLines(true, origin, token, router.adminFromWan !== false, primaryWanInterface(router)).filter((l) => l.includes("hpWgSent")));
  }
  return lines;
}

/** The short answer when nothing changed: "I am alive", the router's log and its access points. */
export function quietScript(token: string, origin?: string): string | null {
  const router = routerByToken(token);
  if (!router) return null;
  recordBeat(token);
  return guardOptionalMenus(["# HotspotPro: nothing new", ...everyTimeLines(token, router, origin), `:do { /system scheduler set [find where name=hotspotpro-control] interval=${CHECKIN_INTERVAL} } on-error={ }`].join("\n")) + "\n";
}

export function buildControl(token: string, origin?: string): ControlBuild | null {
  let router = routerByToken(token);
  if (!router) return null;
  recordBeat(token);
  router = expireFreeWifiIfNeeded(token, router);
  const off = !!router.disconnected || siteIsOff(router);
  const paused = !!router.paused && !off;
  const free = freeWifiActive(router) && !off && !paused;
  const access = { locked: routerLocked(router.ip) };
  // MikroTik RADIUS docs (help.mikrotik.com …/RADIUS + HotSpot captive portal):
  //   1) Local /ip hotspot user is checked FIRST.
  //   2) RADIUS is consulted only when no local user matches.
  //   3) use-radius=yes + /radius service=hotspot for cloud AAA / accounting.
  // So the solid path is ALWAYS sync User Profiles + local voucher users, and ALSO
  // point /radius at HotspotPro when loginMode=cloud and RADIUS is enabled.
  if (router.loginMode === "cloud" && !radiusCloudEnabled()) {
    const value = getState("routers")?.value;
    if (Array.isArray(value)) {
      const row = (value as Row[]).find((r) => r.provisioningToken === token);
      if (row && row.loginMode !== "local") {
        row.loginMode = "local";
        setState("routers", value, "router");
        forgetLocalUsers(token);
      }
    }
  }
  const useRadius = radiusCloudEnabled() && router.loginMode === "cloud";
  // Lines that belong to this check-in only (the others stay true until something is changed).
  const live = new Set<string>(origin && !access.locked ? everyTimeLines(token, router, origin) : []);
  let profiles = new Set<string>(), usersFrom = Infinity;
  const now = (more: string[]) => { for (const l of more) live.add(l); return more; };
  const lines = [
    `# HotspotPro: ${oneLine(router.name)} is ${off ? "DISCONNECTED (internet cut)" : "CONNECTED"}`,
    `# HotspotPro access: ${access.locked ? "locked" : "open"}`,
    `# HotspotPro free wifi: ${free ? "ON" : "off"}`,
    `# HotspotPro login: ${useRadius ? "cloud+local (MikroTik local-first then RADIUS)" : "local"}`,
    `:do { /ip firewall raw ${off ? "enable" : "disable"} [find where comment="${SWITCH_COMMENT}"] } on-error={ }`,
    // Dashboard rename → router identity (also the RADIUS NAS-Identifier, matched by name).
    ...identityLines(router.name),
    `:do { :if ([:len [/ip firewall raw find where comment="HotspotPro paused"]] = 0) do={ /ip firewall raw add chain=prerouting in-interface=hotspotpro-bridge action=accept dst-address-type=local comment="HotspotPro paused" disabled=yes; /ip firewall raw add chain=prerouting in-interface=hotspotpro-bridge action=accept dst-address-type=broadcast comment="HotspotPro paused" disabled=yes; /ip firewall raw add chain=prerouting in-interface=hotspotpro-bridge action=drop comment="HotspotPro paused" disabled=yes } } on-error={ }`,
    `:do { /ip firewall raw ${paused ? "enable" : "disable"} [find where comment="HotspotPro paused"] } on-error={ }`,
    ...pauseLines(router),
    // Plant the lock rules and the offline timer, including on routers set up before this existed.
    `:do { ${accessLockEnsureCommand()} } on-error={ }`,
    `:do { ${accessGuardCommand()} } on-error={ }`,
  ];
  // Sign everyone out so their sessions end properly (and their usage is recorded) instead of hanging on.
  if (off) lines.push(`:do { /ip hotspot active remove [find] } on-error={ }`);
  if (access.locked) {
    // Paid period and grace are over. Cut customer traffic and show the locked page instead of the portal.
    lines.push(
      `:global hpMiss 72`,
      `:do { /ip firewall raw enable [find where comment="${ACCESS_LOCK}"] } on-error={ }`,
      `:do { /ip hotspot active remove [find] } on-error={ }`,
    );
    // Monthly (PPPoE) customers of this router stop as well, and come back when it is paid.
    lines.push(...pppoeLines(token, router.ip, origin, Date.now(), true));
    if (origin) {
      lines.push(
        `:global hpLockState`,
        `:if ($hpLockState != "locked") do={ ${pageFetch(origin, token, "locked.html", "hotspot/login.html")}; ${pageFetch(origin, token, "locked.html", "flash/hotspot/login.html")}; :set hpLockState "locked" }`,
      );
    }
  } else {
    lines.push(
      `:global hpMiss 0`,
      `:do { /ip firewall raw disable [find where comment="${ACCESS_LOCK}"] } on-error={ }`,
      // No open free session. The chosen mode is the only way a voucher gets online.
      // http-pap first so a plain form still works; http-chap works when the login page sends CHAP MD5.
      // http-pap must stay on: the HotspotPro web portal POSTs plaintext username/password to /login.
      // http-pap is required for site-portal Connect (plain password). Keep http-chap too so
      // hp-go.html can CHAP-hash when the profile still advertises a challenge.
      // use-radius + accounting per MikroTik HotSpot docs. interim=received so Acct-Interim-Interval from Access-Accept is used.
      `:do { /ip hotspot profile set [find where name=hotspotpro] trial-uptime-limit=0s use-radius=${useRadius ? "yes" : "no"}${useRadius ? " radius-accounting=yes radius-interim-update=received" : ""} } on-error={ }`,
      // Login By + DNS Name alone every check-in (WinBox Server Profiles).
      ...dnsNameApplyLines(router.name, router.dnsName),
      ...(useRadius ? cloudRadiusEnsureLines(origin) : []),
      ...hotspotReauthEnsureLines(),
      ...(router.routerType === "Existing Router"
        ? []
        : [`:do { /ip hotspot user profile set [find where name=default] shared-users=1 session-timeout=0s idle-timeout=${HOTSPOT_IDLE} keepalive-timeout=${HOTSPOT_KEEPALIVE} mac-cookie-timeout=${deviceRememberRos()} } on-error={ }`]),
        `:do { /system clock set time-zone-name=${region().timezone} } on-error={ }`,
      // Daily backup (on unless switched off for this router): a restore point on the router itself.
      ...backupLines(router),
      // Tethering protection from the main hotspot settings (block / log only / off).
      ...tetheringLines(),
    );
    // Site blocking (the router's own Site blocking tab): the router fetches its list only when it changed.
    if (origin) lines.push(blockCheckLine(currentTenantId(), router.ip, origin, token));
    // Portal pages: only re-download when the router's copy is missing or out of date (see portalPagesLines).
    if (origin) lines.push(...portalPagesLines(origin, token, router.routerType === "Existing Router"));
    const wan = primaryWanInterface(router);
    lines.push(
      `:do { :if ([:len [/ip firewall nat find where comment="HotspotPro NAT"]] = 0) do={ /ip firewall nat add chain=srcnat out-interface=${wan} action=masquerade comment="HotspotPro NAT" } } on-error={ }`,
      `:do { /ip dns set allow-remote-requests=yes } on-error={ }`,
      `:do { /ip hotspot set [find where name=hotspotpro] addresses-per-mac=1 } on-error={ }`,
      ...hotspotLines(router, free),
      ...openPortLines(router),
      ...managementLines(token),
      ...remoteWinboxLines(router.remoteAccessHold !== true, origin ?? "", token, router.adminFromWan !== false, wan),
      ...multiWanLines(router.multiWanMode, router.ispLinks, router.managementPort || "", router.hotspotEnabled !== false),
      ...(router.routerType === "Existing Router" || router.wifiEnabled === false ? [] : wifiApplyLines(ssidForRouter(router), router.wifiPassword || "")),
      // Last word on radius after hotspot/wifi ensure (create-only defaults to no).
      `:do { /ip hotspot profile set [find where name=hotspotpro] use-radius=${useRadius ? "yes" : "no"}${useRadius ? " radius-accounting=yes radius-interim-update=received" : ""} } on-error={ }`,
    );
    // Packages → User Profiles EARLY — before heavy page fetches — so a mid-script failure
    // cannot leave WinBox with only the default profile.
    profiles = new Set(now(packageProfileLines(router.ip)));
    lines.push(...profiles);
    // Keep API + HotspotPro portal hosts reachable before login (phones open /portal directly).
    if (origin) {
      const hosts = new Set<string>();
      for (const value of [origin, portalOrigin(origin), process.env.HOTSPOTPRO_PUBLIC_URL || "", process.env.HOTSPOTPRO_PORTAL_URL || "", process.env.HOTSPOTPRO_SITE_URL || "", SITE_ADDRESS, OLD_SITE_ADDRESS]) {
        try {
          const host = new URL(value).hostname;
          if (host && host !== "localhost" && !/^\d+\.\d+\.\d+\.\d+$/.test(host)) hosts.add(host);
        } catch {
          /* ignore */
        }
      }
      for (const host of hosts) {
        // HTTP by name, and HTTPS by name + by the address the router resolves (the site portal is HTTPS).
        lines.push(walledGardenHostLine(host), ...walledGardenHttpsLines(host));
      }
    }
    // Cloud (RADIUS) mode: vouchers stay in the database and the router asks HotspotPro RADIUS at
    // login, so nothing is copied onto it (the sweep removes leftovers). Local mode: vouchers are kept
    // on the router as hotspot users, and site-portal Connect pushes the one being used.
    if (!useRadius) lines.push(...now(portalPushLines(token, router.ip, origin)));
    const resync = (getState("routerResync")?.value as Record<string, string> | undefined) ?? {};
    if (resync[token] !== SETUP_VERSION) {
      forgetLocalUsers(token);
      setState("routerResync", { ...resync, [token]: SETUP_VERSION }, "server");
    }
    usersFrom = lines.length;
    lines.push(...now(localUserLines(token, router.ip, Date.now(), false, useRadius)));
    // PPPoE customers on this router: accounts on, off (past their paid-up date) or removed.
    lines.push(...now(pppoeLines(token, router.ip, origin)));
    // Devices that skip the login page, or are blocked (Configuration → IP Binding).
    lines.push(...now(ipBindingLines(router.ip)));
    if (useRadius) noteCloudRadiusOnRouter(token, origin);
    // Auto-login pages of logins that are finished or expired leave the router.
    lines.push(...now([autoLoginCleanupLine(openTicketsForToken(token).map((t) => t.id))]));
  }
  // Commands the owner queued on the site (Advanced). Each is downloaded and run once, and the router reports whether it worked.
  const queued = origin ? takeQueuedJobs(token) : [];
  const portalPending = portalPushCodes(token).length > 0 || !!latestTicketForToken(token);
  if (origin) {
    const tls = origin.startsWith("https://") ? " check-certificate=no" : "";
    // When the setup version changes, every connected router downloads and runs the latest setup by itself.
    // The version the router last completed is kept in a small stored script (SETUP_MARK), because
    // globals are wiped on reboot — the old global-only check re-ran the whole setup after every
    // power cut. A router that still has the current version in its global just gets the mark.
    // The setup is imported directly: `:execute script={/import file-name=$hpFile}` cannot see the
    // local $hpFile, so the old update imported nothing and still marked the router as updated.
    lines.push(
      `:global hpSetup; :global hpSetupBusy`,
      `:do { :local hpMark ""; :do { :set hpMark [/system script get [find where name=${SETUP_MARK}] source] } on-error={ }; :if ($hpMark != "${SETUP_VERSION}" && $hpSetup = "${SETUP_VERSION}") do={ ${setupVersionMarkLines().join("; ")}; :set hpMark "${SETUP_VERSION}" }; :if ($hpMark != "${SETUP_VERSION}" && $hpSetupBusy != "1") do={ :set hpSetupBusy "1"; :do { :put "HotspotPro: applying the latest setup (people online stay connected)..."; :do { /file remove [find where name=hotspotpro-setup.rsc] } on-error={ }; :do { /file remove [find where name="flash/hotspotpro-setup.rsc"] } on-error={ }; /tool fetch url="${origin}/api/provision/${token}?wireless=yes&ssid=${encodeURIComponent(ssidForRouter(router))}" dst-path=hotspotpro-setup.rsc${tls}; :delay 2s; :local hpFile "hotspotpro-setup.rsc"; :if ([:len [/file find where name=("flash/" . $hpFile)]] > 0) do={ :set hpFile ("flash/" . $hpFile) }; /import file-name=$hpFile; :set hpSetup "${SETUP_VERSION}"; :global hpWifiSsid; :set hpWifiSsid ""; :put "HotspotPro: router is updated." } on-error={ :put "HotspotPro: setup update will try again on the next check-in." }; :set hpSetupBusy "0" } } on-error={ :set hpSetupBusy "0" }`,
    );
    lines.push(routerLogLine(origin, token, tls), everybodyLine(origin, token, tls));
    // Ping the access points the owner added to this router, so the dashboard shows which are on or off.
    const apLine = apPingLine(origin, token, tls, String(router.ip ?? ""));
    if (apLine) lines.push(apLine);
    for (const job of queued) {
      const base = `${origin}/api/provision/${token}/job/${job.id}`;
      // Run the site command, capture :put/print output, upload it for Open in browser.
      // Always resolve flash/… — boards that only have flash store fetches there, and a bare
      // import name fails so packages/vouchers never land (job still looked "ok").
      // Do NOT put $vars inside :execute script={...} — that scope often does not see them.
      lines.push(...now([
        `:do { :local hpOk 1; :do { /file remove [find where name=hotspotpro-job-body.rsc] } on-error={ }; :do { /file remove [find where name="flash/hotspotpro-job-body.rsc"] } on-error={ }; :do { /file remove [find where name=hotspotpro-job-out.txt] } on-error={ }; :do { /file remove [find where name="flash/hotspotpro-job-out.txt"] } on-error={ }; /tool fetch url="${base}" dst-path=hotspotpro-job-body.rsc${tls}; :delay 1s; :if ([:len [/file find where name="flash/hotspotpro-job-body.rsc"]] > 0) do={ :do { /import file-name=flash/hotspotpro-job-body.rsc } on-error={ :set hpOk 0 } } else={ :do { /import file-name=hotspotpro-job-body.rsc } on-error={ :set hpOk 0 } }; :do { /tool fetch url=("${base}/result?ok=" . $hpOk) src-path=hotspotpro-job-out.txt upload=yes http-method=post keep-result=no${tls} } on-error={ :do { /tool fetch url=("${base}/result?ok=" . $hpOk) src-path=flash/hotspotpro-job-out.txt upload=yes http-method=post keep-result=no${tls} } on-error={ /tool fetch url=("${base}/result?ok=" . $hpOk) keep-result=no${tls} } } } on-error={ }`,
      ]));
    }
  }
  // Speed up while a portal Connect push or site job is waiting.
  // Portal Connect needs the next check-in immediately so the voucher + hp-go.html land.
  // 3s, not 1s: the check-in is a ~50 KB script, and at 1s the runs overlapped on small boards.
  const interval = queued.length > 0 || portalPending ? "3s" : CHECKIN_INTERVAL;
  lines.push(...now([`:do { /system scheduler set [find where name=hotspotpro-control] interval=${interval} } on-error={ }`]));
  if (origin) {
    const source = checkInBody(origin, token).replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\$/g, "\\$");
    // Stamp includes API host so moving from Render → Fly rewrites the check-in URL
    // (status/CPU) without waiting for a manual paste when the router can still reach us.
    let originHost = "api";
    try {
      originHost = new URL(origin).host.replace(/[^A-Za-z0-9.-]/g, "") || "api";
    } catch {
      /* ignore */
    }
    // A short hash of the check-in code itself, so any change to it reaches routers already set up.
    let bodyHash = 0;
    for (let i = 0; i < source.length; i += 1) bodyHash = (bodyHash * 31 + source.charCodeAt(i)) >>> 0;
    const ctlStamp = `${SETUP_VERSION}.${bodyHash.toString(36)}@${originHost}`;
    lines.push(
      `:global hpCtlVer`,
      `:if ($hpCtlVer != "${ctlStamp}") do={ :do { /system script set [find where name=hotspotpro-control] source="${source}" } on-error={ }; :set hpCtlVer "${ctlStamp}" }`,
    );
    lines.push(...fastPushLines(origin, token));
    if (siteTrackingEnabled()) lines.push(...siteReportLines(origin, token, flowTargetHost(), flowPort()));
    lines.push(...networkMapLines(origin, token, mapFeatureOn()));
    lines.push(...lineReportLines(router.multiWanMode, router.ispLinks, router.managementPort || "", origin, token));
  }
  markServed(token);
  // Any line still touching a menu this router may not have is parsed at run time, so it can no
  // longer stop the rest of the check-in (packages, vouchers, jobs) — see guardOptionalMenus.
  return {
    full: () => guardOptionalMenus(lines.join("\n")) + "\n",
    lean: access.locked || off ? null : () => guardOptionalMenus(["# HotspotPro: what is new", ...lines.filter((l, i) => live.has(l) && !(i >= usersFrom && profiles.has(l)))].join("\n")) + "\n", // the package profiles once, not twice
    settled: lines.filter((l) => !live.has(l)).join("\n"),
  };
}

const IPV4_ADDR = /^(?:\d{1,3}\.){3}\d{1,3}$/;

/** Keep MikroTik /radius pointed at HotspotPro so cloud vouchers authenticate on Connect. */
function cloudRadiusEnsureLines(origin?: string): string[] {
  if (!radiusCloudEnabled()) return [];
  let fallback = "";
  try {
    if (origin) fallback = new URL(origin).hostname;
  } catch {
    /* ignore */
  }
  const host = radiusPublicHost(fallback).replace(/[^0-9A-Za-z.:-]/g, "");
  if (!host) return [];
  const secret = radiusSecret().replace(/"/g, "");
  const { authPort, acctPort } = radiusPorts();
  const ports = `authentication-port=${authPort} accounting-port=${acctPort}`;
  // MikroTik /radius client: service=hotspot, longer timeout for Africa→cloud RTT,
  // require-message-auth=no so older/edge cases do not mark good Accepts as bad-replies
  // (we still send Message-Authenticator from the server for ROS that require it).
  const lines = [
    `:do { /radius remove [find where comment="HotspotPro"] } on-error={ }`,
  ];
  if (IPV4_ADDR.test(host)) {
    lines.push(`:do { /radius add service=hotspot address=${host} secret="${secret}" ${ports} timeout=5s comment="HotspotPro" } on-error={ }`);
  } else {
    lines.push(`:local hpRad ""`);
    lines.push(`:do { :set hpRad [/resolve "${host}"] } on-error={ }`);
    lines.push(`:if ([:len $hpRad] > 0) do={ :do { /radius add service=hotspot address=$hpRad secret="${secret}" ${ports} timeout=5s comment="HotspotPro" } on-error={ } }`);
  }
  lines.push(`:do { /radius set [find where comment="HotspotPro"] require-message-auth=no } on-error={ }`);
  lines.push(`:do { :put ("HotspotPro: RADIUS hotspot → " . "${host}" . ":" . "${authPort}") } on-error={ }`);
  return lines;
}

/** Mirror RADIUS details onto the saved router so the dashboard shows the live cloud target. */
function noteCloudRadiusOnRouter(token: string, origin?: string) {
  const value = getState("routers")?.value;
  if (!Array.isArray(value)) return;
  let fallback = "";
  try {
    if (origin) fallback = new URL(origin).hostname;
  } catch {
    /* ignore */
  }
  const host = radiusPublicHost(fallback);
  if (!host) return;
  const { authPort, acctPort } = radiusPorts();
  let changed = false;
  const next = (value as Row[]).map((row) => {
    if (row.provisioningToken !== token) return row;
    const cur = row as Row & { radiusAddress?: string | null; radiusAuthPort?: number; radiusAccountingPort?: number };
    if (cur.radiusAddress === host && cur.radiusAuthPort === authPort && cur.radiusAccountingPort === acctPort) return row;
    changed = true;
    return { ...row, radiusAddress: host, radiusAuthPort: authPort, radiusAccountingPort: acctPort };
  });
  if (changed) setState("routers", next, "router");
}

function ipv4(value: string | null | undefined) {
  return value && /^(?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\.(?:25[0-5]|2[0-4]\d|1?\d?\d)){3}$/.test(value) ? value : "";
}

function isPrivate(ip: string) {
  const [a, b] = ip.split(".").map(Number);
  if (a === 10 || a === 127) return true;
  if (a === 192 && b === 168) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  return false;
}

/** Save the CPU, memory and uptime the router just reported, and where WinBox can be reached. */
function hourKey(ms: number) {
  return new Date(ms).toISOString().slice(0, 13);
}

function uptimePercent(hours: string[], days: number, nowMs: number) {
  if (!hours.length) return null;
  const start = nowMs - days * 86400000;
  const seen = hours.filter((hour) => {
    const at = Date.parse(`${hour}:00:00.000Z`);
    return Number.isFinite(at) && at >= start;
  });
  const first = Date.parse(`${hours[0]}:00:00.000Z`);
  const windowStart = Math.max(start, Number.isFinite(first) ? first : nowMs);
  const possible = Math.max(1, Math.round((nowMs - windowStart) / 3600000));
  return Math.max(0, Math.min(100, Math.round((100 * new Set(seen).size) / possible)));
}

type ActiveDashRow = Record<string, unknown> & { voucherUsername?: string; routerIp?: string; status?: string; lastSeenMs?: number };

/** Keep Active Users in step with hotspot users reported on each router check-in (local + cloud). */
function syncActiveUsersFromRouter(routerIp: string, users: string[] | null | undefined) {
  if (users === null || users === undefined) return;
  const now = Date.now();
  const live = new Set(users.map((name) => name.toLowerCase()));
  const rows = list<ActiveDashRow>("activeUsers");
  const kept = rows.flatMap((row) => {
    if (row.routerIp !== routerIp) return [row];
    const name = String(row.voucherUsername || "").toLowerCase();
    if (!name) return [];
    if (live.has(name)) return [row];
    // Paused or blocked by the owner: signed out, but still listed so it can be undone.
    return findVoucher(name)?.hold ? [{ ...row, status: "Offline" }] : [];
  });
  earnLoyalty(routerIp, users.filter((u) => !isAway(routerIp, u)), now);
  const next: ActiveDashRow[] = [...kept];
  for (const username of users) {
    // Same voucher whatever router tag the row has (RADIUS rows used the router's source address).
    const existing = next.findIndex((row) => String(row.voucherUsername || "").toLowerCase() === username.toLowerCase());
    const voucher = findVoucher(username);
    const pkg = voucher ? findPackageByName(voucher.packageName) : null;
    const noTime = !!voucher && voucherLimitBy(voucher) === "data";
    const base: ActiveDashRow = {
      phone: businessPhone(voucher) ?? "—",
      package: voucher?.packageName ?? "Unknown",
      accessType: "Hotspot",
      voucherUsername: username,
      voucherPassword: voucher?.password ?? "",
      duration: noTime ? "Unlimited time" : pkg ? `${Math.round(packageSeconds(pkg) / 60)}m` : "—",
      timeSpent: "—",
      timeLeft: noTime ? "Unlimited time" : voucher?.expiresAtMs ? `${Math.max(0, Math.floor((voucher.expiresAtMs - now) / 60000))}m` : "—",
      dataUsed: "—",
      dataLeft: "—",
      expiresAt: voucher?.expiresAtMs ? new Date(voucher.expiresAtMs).toISOString().slice(0, 16).replace("T", " ") : "—",
      status: "Active",
      macAddress: voucher?.boundMac ?? "",
      routerIp,
      lastSeenMs: now,
      source: "check-in",
    };
    if (existing >= 0) {
      // Keep what RADIUS knew (MAC, time used, data) and take this router's id.
      const prev = next[existing];
      // Time left follows the voucher (it may have been extended); RADIUS writes its own.
      const clock = prev.source === "check-in" && voucher?.expiresAtMs ? { timeLeft: base.timeLeft, expiresAt: base.expiresAt } : {};
      next[existing] = { ...base, ...prev, ...clock, routerIp, status: isAway(routerIp, username) ? "Offline" : "Active", lastSeenMs: now, macAddress: prev.macAddress || base.macAddress };
    } else next.unshift({ ...base, status: isAway(routerIp, username) ? "Offline" : "Active" });
  }
  setState("activeUsers", dedupeActiveUsers(next), "server");
}

/**
 * One row per voucher and device. A row without a MAC is dropped when the same voucher has a row with
 * one; among the rest the newest wins. Also clears duplicates saved before this existed.
 */
function dedupeActiveUsers(rows: ActiveDashRow[]): ActiveDashRow[] {
  const name = (r: ActiveDashRow) => String(r.voucherUsername || "").toLowerCase();
  const mac = (r: ActiveDashRow) => String((r as { macAddress?: string }).macAddress || "").toUpperCase();
  const withMac = new Set(rows.filter((r) => mac(r)).map(name));
  const best = new Map<string, ActiveDashRow>();
  for (const r of rows) {
    if (!mac(r) && withMac.has(name(r))) continue;
    const key = `${name(r)}|${mac(r)}`;
    const seen = best.get(key);
    if (!seen || (r.lastSeenMs ?? 0) > (seen.lastSeenMs ?? 0)) best.set(key, r);
  }
  const keep = new Set(best.values());
  return rows.filter((r) => keep.has(r));
}

/** A device the router hears on one of its ports, as it reported it at check-in. */
export type RouterNeighbor = { mac: string; address: string; identity: string; board: string; platform: string; iface: string };
type KeptNeighbor = RouterNeighbor & { firstSeenAt: string; lastSeenAt: string; online: boolean };
const NEIGHBOR_KEEP_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * The devices behind this router (access points and the like), kept for a week after they were last
 * heard so one that goes down shows as offline instead of vanishing. The ISP side (the WAN port) is
 * left out: whatever is there is the provider's equipment, not part of this network.
 */
function mergeNeighbors(previous: unknown, heard: RouterNeighbor[], wan: string, nowMs: number): KeptNeighbor[] {
  const now = new Date(nowMs).toISOString();
  const onWan = (iface: string) => iface.split(/[,;]/).some((x) => x === wan);
  const old = Array.isArray(previous) ? (previous as KeptNeighbor[]).filter((n) => n && typeof n.mac === "string") : [];
  const byMac = new Map<string, KeptNeighbor>();
  for (const n of old) byMac.set(n.mac, { ...n, online: false });
  for (const n of heard) {
    if (onWan(n.iface)) continue;
    const before = byMac.get(n.mac);
    byMac.set(n.mac, { ...n, firstSeenAt: before?.firstSeenAt ?? now, lastSeenAt: now, online: true });
  }
  return [...byMac.values()]
    .filter((n) => n.online || nowMs - Date.parse(n.lastSeenAt) < NEIGHBOR_KEEP_MS)
    .sort((a, b) => Number(b.online) - Number(a.online) || a.mac.localeCompare(b.mac))
    .slice(0, 40);
}

export function recordRouterStats(token: string, stats: { neighbors?: RouterNeighbor[] | null; routerUsers?: { name: string; group: string }[] | null; ports?: string[] | null; cpu: number | null; memory: number | null; uptime?: string | null; version?: string | null; architecture?: string | null; cpuCount?: string | null; board?: string | null; identity?: string | null; channel?: string | null; clients?: number | null; users?: string[] | null; dns?: string | null; pub?: string | null; wan?: string | null; serial?: string | null; softwareId?: string | null }) {
  if (stats.users?.length) noteLiveVouchers(stats.users, Date.now(), findRouterByToken(token)?.ip ?? null);
  if (Array.isArray(stats.users)) {
    const router = findRouterByToken(token) as { ip?: string; awayUsers?: unknown } | null;
    const away = Array.isArray(router?.awayUsers) ? (router.awayUsers as string[]) : [];
    if (router?.ip) noteVoucherPresence(router.ip, stats.users.filter((u) => !away.includes(u)), Date.now(), false);
  }
  // Package/voucher pruning: clear vouchers whose days, data or prune period are used up.
  try {
    pruneUsedUpVouchers(Date.now(), { token, users: stats.users ?? [] });
  } catch {
    /* never let pruning break a check-in */
  }
  const value = getState("routers")?.value;
  if (!Array.isArray(value)) return;
  let changed = false;
  let routerIp = "";
  const next = (value as Record<string, unknown>[]).map((row) => {
    if (!row || row.provisioningToken !== token) return row;
    changed = true;
    routerIp = typeof row.ip === "string" ? row.ip : "";
    const nowMs = Date.now();
    const checked = new Date(nowMs).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" });
    // A live check-in means the router is online — clear stale provision errors so the UI shows Online, not "error".
    const updated: Record<string, unknown> = {
      ...row,
      lastSeen: "Just now",
      lastConnectedAt: checked,
      status: "Online",
      health: "ok",
      lastError: null,
      provisioningStatus: row.provisioningStatus === "Pending" || row.provisioningStatus === "Not Started" ? "Provisioned" : row.provisioningStatus,
    };
    if (stats.cpu !== null) updated.cpu = stats.cpu;
    if (stats.memory !== null) updated.memory = stats.memory;
    if (stats.uptime) updated.uptime = stats.uptime;
    if (stats.version) updated.routerOSVersion = stats.channel ? `${stats.version} (${stats.channel})` : stats.version;
    if (stats.architecture) updated.architecture = stats.architecture;
    if (stats.cpuCount) updated.cpuCount = stats.cpuCount;
    if (stats.board) updated.hardwareModel = stats.board;
    if (stats.serial) updated.hardwareSerial = stats.serial;
    if (stats.ports && stats.ports.length) updated.ports = stats.ports;
    if (stats.routerUsers && stats.routerUsers.length) updated.routerUsers = stats.routerUsers;
    if (stats.neighbors) updated.neighbors = mergeNeighbors(row.neighbors, stats.neighbors, typeof row.wanInterface === "string" && row.wanInterface.trim() ? row.wanInterface.trim() : "ether1", nowMs);
    if (stats.softwareId) updated.softwareId = stats.softwareId;
    // The dashboard name is the source of truth (the check-in pushes it to the router). Keep what the
    // router reports separately — copying it into `name` reverted every rename within one check-in.
    if (stats.identity) updated.routerIdentity = stats.identity;
    if (stats.wan) updated.wanAddress = stats.wan;
    const seen = Array.isArray(row.seenHours) ? row.seenHours.filter((hour): hour is string => typeof hour === "string") : [];
    const hour = hourKey(nowMs);
    const seenHours = [...new Set([...seen, hour])].filter((item) => Date.parse(`${item}:00:00.000Z`) >= nowMs - 31 * 86400000).slice(-800);
    updated.seenHours = seenHours;
    // On/off bar: exact off periods from now on; hours before the log existed fall back to seenHours.
    updated.lastBeatMs = nowMs;
    updated.outageLogSinceMs = typeof row.outageLogSinceMs === "number" ? row.outageLogSinceMs : nowMs;
    updated.outageLog = outageLogOf(token);
    updated.uptime7Day = uptimePercent(seenHours, 7, nowMs);
    updated.uptime30Day = uptimePercent(seenHours, 30, nowMs);
    if (stats.clients !== null && stats.clients !== undefined) updated.clients = stats.clients;
    if (stats.users) updated.liveUsers = stats.users;
    const remoteOn = row.remoteAccessHold !== true;
    if (!remoteOn) {
      updated.winboxAddress = "192.168.88.1";
      updated.winboxReach = "lan";
      updated.wireguardConfig = null;
      updated.wireguardTunnelIp = null;
      updated.remoteAccessEnabled = false;
    } else {
      updated.remoteAccessEnabled = true;
      const wanIp = ipv4(stats.wan);
      const name = stats.dns && /^[A-Za-z0-9.-]{1,80}$/.test(stats.dns) ? stats.dns : "";
      if (wanIp && !isPrivate(wanIp)) {
        updated.winboxReach = "direct";
        updated.winboxAddress = `${name || wanIp}:8291`;
        updated.winboxRelay = false;
        // Public path — laptop WinBox does not need the Back To Home tunnel IP.
        if (!row.wireguardConfig) updated.wireguardTunnelIp = null;
      } else if (wanIp || name || ipv4(stats.pub) || row.wireguardConfig || row.winboxReach === "relay") {
        // NAT / CGNAT — prefer cloud relay address when configured; else legacy tunnel IP.
        const relay = row.wireguardConfig ? winboxRelayAddress(token) : "";
        if (relay) {
          updated.winboxReach = "direct";
          updated.winboxAddress = relay;
          updated.wireguardTunnelIp = null;
          updated.winboxRelay = true;
        } else {
          updated.winboxReach = "relay";
          updated.winboxAddress = "192.168.216.1";
          updated.wireguardTunnelIp = "192.168.216.1";
        }
      } else {
        // Remote on but WAN not reported yet — still reserve the tunnel IP so the UI is not blank.
        updated.winboxReach = "relay";
        updated.winboxAddress = "192.168.216.1";
        updated.wireguardTunnelIp = "192.168.216.1";
      }
    }
    return updated;
  });
  if (changed) setState("routers", next, "router", true);
  if (changed && routerIp) syncActiveUsersFromRouter(routerIp, stats.users ?? []);
}

/** How each internet line is doing, as the router tested it. `since` is when it last changed. */
export function recordLineStates(token: string, states: { port: string; state: LineState }[]) {
  const value = getState("routers")?.value;
  if (!Array.isArray(value)) return;
  let changed = false;
  const now = new Date().toISOString();
  const next = (value as Record<string, unknown>[]).map((row) => {
    if (!row || row.provisioningToken !== token) return row;
    changed = true;
    const old = Array.isArray(row.lineStates) ? (row.lineStates as { port: string; state: LineState; since: string; worked?: boolean }[]) : [];
    return {
      ...row,
      // `worked`: it has brought internet in before, so an empty port is a lost line and not one never used.
      lineStates: states.map((line) => {
        const was = old.find((o) => o?.port === line.port);
        return { ...line, since: was?.state === line.state ? was.since : now, ...(line.state === "up" || was?.worked ? { worked: true } : {}) };
      }),
      lineStatesAt: now,
    };
  });
  if (changed) setState("routers", next, "router");
}

/** Pull a WireGuard client conf out of raw / multipart /tool fetch upload bodies. */
function extractWireguardConf(raw: string) {
  const text = raw.replace(/\0/g, "").trim();
  if (!text) return "";
  const start = text.indexOf("[Interface]");
  if (start < 0) return "";
  let conf = text.slice(start);
  // Multipart uploads sometimes append a boundary after the conf.
  const boundary = conf.search(/\r?\n------/);
  if (boundary > 0) conf = conf.slice(0, boundary);
  conf = conf.trim();
  if (conf.length < 20 || conf.length > 8000) return "";
  if (!conf.includes("PrivateKey") || !conf.includes("[Peer]")) return "";
  return conf;
}

/** The router posts its Back to Home WireGuard file once remote access is on. */
export function saveWireguardConfig(token: string, body: string) {
  const conf = extractWireguardConf(body);
  if (!conf) return false;
  const value = getState("routers")?.value;
  if (!Array.isArray(value)) return false;
  let changed = false;
  const next = (value as Record<string, unknown>[]).map((row) => {
    if (!row || row.provisioningToken !== token || row.remoteAccessHold === true) return row;
    changed = true;
    return {
      ...row,
      wireguardConfig: conf,
      // A router with its own public address keeps that one; the others get theirs from the relay (below).
      ...(row.winboxReach === "direct" ? {} : { wireguardTunnelIp: "192.168.216.1", winboxReach: "relay", winboxAddress: "192.168.216.1" }),
      remoteAccessEnabled: true,
    };
  });
  if (changed) {
    setState("routers", next, "router");
    // The relay holds the WireGuard side, so whoever opens WinBox needs nothing else.
    void syncWinboxRelay();
  }
  return changed;
}

export type ControlStatus = {
  disconnected: boolean;
  hasToken: boolean;
  hotspot: boolean;
  lastCheckInAt: string | null;
  /** The router is asking for instructions, so it will follow Disconnect / Reconnect. */
  enforced: boolean;
  /** It used to ask every 30 s and has now been quiet for 2+ minutes: it lost its internet or power. */
  lostSignal: boolean;
  /** The last time it went quiet and then came back. */
  outage: { from: string; to: string } | null;
  setupPath: string | null;
};

export function controlStatus(routerIp: string, list: Row[] = rows()): ControlStatus | null {
  const router = list.find((r) => r.ip === routerIp);
  if (!router) return null;
  const token = router.provisioningToken ?? null;
  const last = token ? beatOf(token) : null;
  const quietFor = last ? Date.now() - Date.parse(last) : null;
  // Provisioned but never checked in counts as offline for the dashboard.
  const neverHeard = !!token && !last && router.provisioningStatus === "Provisioned";
  return {
    disconnected: !!router.disconnected,
    hasToken: !!token,
    hotspot: router.hotspotEnabled !== false,
    lastCheckInAt: last,
    enforced: quietFor !== null && quietFor < SILENT_MS,
    lostSignal: neverHeard || (quietFor !== null && quietFor >= SILENT_MS),
    outage: token ? outageOf(token) : null,
    setupPath: token ? `/api/provision/${token}/control-setup` : null,
  };
}

/**
 * When a router stops asking for instructions (power/internet gone), mark it Offline
 * on the saved router row so every status badge shows Offline — not stuck on Online.
 * Admin Disconnect already sets Offline; check-in sets Online again when contact returns.
 * `flipsOnly` (the server's own pass every minute): leave a router that is already Offline alone, so a router
 * that stays off does not cause a save every minute.
 */
export function syncRouterPresenceFromBeats(flipsOnly = false): void {
  const value = getState("routers")?.value;
  if (!Array.isArray(value)) return;
  let changed = false;
  const now = Date.now();
  const next = (value as Record<string, unknown>[]).map((row) => {
    if (!row || typeof row.provisioningToken !== "string" || !row.provisioningToken) return row;
    if (row.vendor === "Cloud") return row; // a cloud gateway never checks in; its own page shows its activity
    if (isLoginGateway(row) && row.disconnected !== true && !siteIsOff(row as { siteId?: string | null })) {
      // Never checks in: "Online" means customers are using it.
      const status = gatewayInUse(row, now) ? "Online" : "Offline";
      if (row.status === status) return row;
      changed = true;
      return { ...row, status, health: status === "Online" ? "ok" : "offline" };
    }
    if (row.disconnected === true || siteIsOff(row as { siteId?: string | null })) {
      // Admin cut internet — stay Offline even while the router still checks in.
      if (row.status !== "Offline") {
        changed = true;
        return { ...row, status: "Offline", health: "offline" };
      }
      return row;
    }
    const last = beatOf(row.provisioningToken);
    const provisioned = row.provisioningStatus === "Provisioned";
    if (!last) {
      if (provisioned && row.status === "Online") {
        changed = true;
        return { ...row, status: "Offline", health: "offline", lastSeen: "No contact yet" };
      }
      return row;
    }
    const quiet = now - Date.parse(last);
    if (!Number.isFinite(quiet)) return row;
    if (quiet >= SILENT_MS) {
      const minutes = Math.max(1, Math.round(quiet / 60000));
      const lastSeen = `Offline · no contact for ${minutes}m`;
      if (row.status !== "Offline" || row.health !== "offline" || (!flipsOnly && row.lastSeen !== lastSeen)) {
        changed = true;
        return { ...row, status: "Offline", health: "offline", lastSeen };
      }
      return row;
    }
    // In contact again — restore Online unless something else already did.
    if (row.status === "Offline" && row.health === "offline") {
      changed = true;
      return { ...row, status: "Online", health: "ok", lastSeen: "Just now" };
    }
    return row;
  });
  if (changed) setState("routers", next, "router");
}

/** Every router at once, keyed by ip (the lists poll this). */
export function allControlStatus(): Record<string, ControlStatus> {
  syncRouterPresenceFromBeats();
  const list = rows();
  const out: Record<string, ControlStatus> = {};
  for (const r of list) {
    const status = controlStatus(r.ip, list);
    if (status) out[r.ip] = status;
  }
  return out;
}
