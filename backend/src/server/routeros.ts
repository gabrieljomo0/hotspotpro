// Builds the RouterOS (MikroTik) script a router downloads from
//   /api/provision/<token>
// WAN DHCP, hotspot LAN, DHCP server, hotspot service, walled garden, the
// captive-portal pages, and optional WiFi. Safe to run again: existing HotspotPro
// pieces are updated in place so people already online are not kicked offline.

import { NOT_OURS } from "./ipBindings";
import { cleanLoginName, safeLoginName } from "./loginName";
import { region } from "./region";
import { deviceRememberRos, tetheringLines, tetheringMode } from "./hotspotPolicy";
import { cleanWifiPassword, legacyWifiSecurity, wifiSecurity } from "./wifiApply";
import dns from "node:dns";
import { hotspotProfileEnsureLine, hotspotServerEnsureLine, walledGardenHostLine, walledGardenHttpsLines, walledGardenIpLine } from "./hotspotEnsure";
import { logoutApplyLine } from "./hotspotLogout";
import { offlineDnsClearCode, offlineDnsSetCode } from "./offlinePortal";
import { applyHtmlDirectoryRos, PORTAL_MARKER } from "./hotspotPages";
import { packageProfileLines } from "./localUsers";

/** Bump this when the setup script changes. Connected routers download the new setup on the next check-in. */
// v63: optional menus parsed at run time, setup version kept across reboots, direct /import for
// updates. Routers on v62 believed they were updated while the import never ran, so all re-run once.
// v64: our login page on an Existing Router's own hotspots, and pages small enough for older RouterOS to read back.
// v65: the hotspot starts only once our login page is on the router.
export const SETUP_VERSION = "v65";

/** Default check-in spacing. Keep modest so weak African links stay healthy with many routers. */
export const CHECKIN_INTERVAL = "10s";

/**
 * Hotspot keepalive: how long a logged-in device may be out of reach (Wi-Fi off, left the area)
 * before its session ends. 20 minutes covers a quick Wi-Fi toggle or a walk away, then frees the
 * session (and its device slot); the MAC cookie logs the phone back in by itself when it returns.
 * Idle timeout stays off: a phone with its screen off sends little traffic and must not be signed out.
 */
export const HOTSPOT_KEEPALIVE = "20m";

/**
 * Hotspot idle timeout: a phone that sends nothing for 3 minutes (screen off) is signed out of the
 * hotspot, which frees its session. Its MAC cookie is kept (see hotspotLogout), so as soon as the
 * screen comes on and the phone talks again it is logged straight back in, without the portal,
 * while the voucher still has time and data.
 */
export const HOTSPOT_IDLE = "3m";

/**
 * WinBox Server Profiles → Login By.
 * HTTP PAP is required for portal Connect / hp-go.html (plain password POST).
 * HTTP CHAP + Cookie + MAC Cookie stay on.
 * MAC Cookie (not bare MAC) is what re-auths after Wi‑Fi off/on while the voucher still has time/data.
 * Bare MAC must stay OFF — without a matching MAC user, MikroTik rejects the phone
 * first and voucher dial bounces straight back to the captive portal (no internet).
 */
export const HOTSPOT_LOGIN_BY = "cookie,http-chap,http-pap,mac-cookie";

/**
 * Menus / properties that only exist on some routers. RouterOS checks command names when it
 * PARSES a line, so `:do { /interface wifiwave2 ... } on-error={ }` does not catch a missing menu:
 * the line is a syntax error and /import stops right there. wifiwave2 is gone since 7.13, /interface
 * wifi is missing on the old wireless package, and so on — so every router hit one of these, and the
 * rest of the check-in (packages, vouchers, queued jobs, setup updates) never ran.
 */
const OPTIONAL_MENU =
  /\/interface (?:wifi|wifiwave2|wireless|detect-internet)\b|back-to-home-vpn|vpn-wireguard-client-config|html-directory-override|require-message-auth/;

function rosString(code: string) {
  return `"${code.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\$/g, "\\$")}"`;
}

/**
 * One command that uses an optional menu, parsed at run time so a missing menu is a normal,
 * caught error. The code cannot see outer :local variables — pass needed globals by name.
 */
export function optionalRos(code: string, globals: string[] = []): string {
  const head = globals.map((name) => `:global ${name}; `).join("");
  return `:do { :local hpOpt [:parse ${rosString(head + code)}]; $hpOpt } on-error={ }`;
}

/** The line without its "..." strings (code already wrapped by optionalRos lives in strings). */
function outsideStrings(line: string) {
  return line.replace(/"(?:\\.|[^"\\])*"/g, '""');
}

/**
 * Safety net for whole scripts: any line that still touches an optional menu outside a string is
 * wrapped as a unit (so only that line is skipped on routers without the menu). Lines that mix
 * several optional menus should use optionalRos per command instead, so one missing menu does not
 * take the others down with it. Globals the line reads are re-declared inside.
 */
export function guardOptionalMenus(script: string): string {
  const globals = new Set<string>();
  for (const m of script.matchAll(/:global ([A-Za-z][A-Za-z0-9]*)/g)) globals.add(m[1]);
  return script
    .split("\n")
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#") || !OPTIONAL_MENU.test(outsideStrings(line))) return line;
      const declared = new Set<string>();
      for (const m of line.matchAll(/:(?:local|global|foreach) ([A-Za-z][A-Za-z0-9]*)/g)) declared.add(m[1]);
      const used = new Set<string>();
      for (const m of line.matchAll(/(?<!\\)\$([A-Za-z][A-Za-z0-9]*)/g)) if (!declared.has(m[1]) && globals.has(m[1])) used.add(m[1]);
      return optionalRos(trimmed, [...used]);
    })
    .join("\n");
}

/** Hotspot login DNS name (MikroTik profile dns-name). Prefer a manually typed value; else first 4 letters of the router name. */
export function loginDnsFromName(routerName: string, given?: string): string {
  const typed = safeLoginName(given || "");
  if (typed.length > 0) return typed;
  const fromName = routerName.toLowerCase().replace(/[^a-z]/g, "").slice(0, 4);
  return fromName || "wifi";
}

/**
 * The names' addresses in the router's own DNS. Only written where they differ: taking the name away for a moment
 * lets a phone that asks just then learn that the login page does not exist.
 */
const loginDnsRos = (names: string[]) =>
  `:local hpGi [:toip $g]; :foreach hpN in={${names.map((n) => `"${n}"`).join(";")}} do={ :if ([:len [/ip dns static find where comment="HotspotPro login" && name=$hpN && address=$hpGi]] = 0) do={ /ip dns static remove [find where comment="HotspotPro login" && name=$hpN]; /ip dns static add name=$hpN address=$g comment="HotspotPro login" } }; /ip dns static remove [find where comment="HotspotPro login"${names.map((n) => ` && name!="${n}"`).join("")}]`;

/** Every name that opens this router's login page: the one in use, and the one that was typed (vouchers were printed with it). */
export function loginNames(routerName: string, given?: string): string[] {
  return [...new Set([loginDnsFromName(routerName, given), cleanLoginName(given || "")])].filter((n) => /^[a-z0-9]/.test(n));
}

/**
 * Force Server Profiles → DNS Name + Login By in WinBox.
 * DNS Name and login-by are set alone — never bundle with use-radius (one failure used to leave DNS Name blank).
 */
export function dnsNameApplyLines(routerName: string, given?: string): string[] {
  const dns = loginDnsFromName(routerName, given);
  return [
    `# HotspotPro Server Profile DNS Name: ${dns}`,
    hotspotProfileEnsureLine({ onCreate: ["hotspot-address=10.10.0.1", "trial-uptime-limit=0s"] }),
    // dns-name without quotes (RouterOS accepts a simple hostname); WinBox DNS Name column must not stay blank.
    `:do { /ip hotspot profile set [find where name=hotspotpro] dns-name=${dns} } on-error={ :log warning "HotspotPro: could not set dns-name on hotspotpro" }`,
    `:do { /ip hotspot profile set [find where name=hotspotpro] login-by=${HOTSPOT_LOGIN_BY} } on-error={ }`,
    // Also write onto whatever profile the live server uses (hsprof1 / default / renamed).
    `:do { :local p [/ip hotspot get [find where name=hotspotpro] profile]; :if ([:len $p] > 0) do={ /ip hotspot profile set [find where name=$p] dns-name=${dns}; /ip hotspot profile set [find where name=$p] login-by=${HOTSPOT_LOGIN_BY} } } on-error={ }`,
    // Do NOT remove unauthorized hosts here. This runs every check-in, and removing a phone's host
    // while it sits on the login page gives it a new CHAP challenge — the voucher it then submits is
    // hashed with the old one, is rejected, and the phone bounces back to the portal.
    `:do { :local a ""; :do { :set a [/ip address get [find where interface=hotspotpro-bridge comment="HotspotPro"] address] } on-error={ }; :if ([:len $a] = 0) do={ :do { :set a [/ip address get [find where interface=hotspotpro-bridge] address] } on-error={ } }; :if ([:len $a] > 0) do={ :local g [:pick $a 0 [:find $a "/"]]; ${loginDnsRos(loginNames(routerName, given))}; /ip dns set allow-remote-requests=yes } } on-error={ }`,
    `:do { :local d [/ip hotspot profile get [find where name=hotspotpro] dns-name]; :if ([:len $d] = 0) do={ :log warning "HotspotPro: Server Profiles DNS Name is still empty"; :put "HotspotPro: DNS Name is still empty — open IP → Hotspot → Server Profiles" } else={ :put ("HotspotPro: DNS Name is " . $d) } } on-error={ }`,
  ];
}

export type ProvisionRouter = {
  name: string;
  /** Dashboard / live router id — used to scope package → User Profiles. */
  ip?: string;
  hotspotEnabled?: boolean;
  hotspotNetwork?: string;
  hotspotGatewayIp?: string;
  hotspotDnsServers?: string;
  dnsName?: string;
  routerType?: string;
  hasWireless?: boolean;
  /** The port the internet (ISP) cable goes into. Always ether1 unless the owner says otherwise. */
  wanInterface?: string;
  /** The port the owner's computer (the one running HotspotPro) is plugged into. It stays OUT of the hotspot, so the connection is never lost. */
  managementPort?: string;
  /** When true, the script counts the ethernet ports and keeps the last one out of the hotspot. */
  lastPortFree?: boolean;
  /** Let WinBox reach the router from the PRIVATE network on the ISP port (e.g. the Starlink router's WiFi), which the factory firewall blocks. */
  adminFromWan?: boolean;
  pppoeEnabled?: boolean;
  pppoeNetwork?: string;
  /** Optional Wi-Fi password (8-63 characters); empty = open Wi-Fi with the captive portal. */
  wifiPassword?: string;
  /** One at a time: cloud asks this server for every login; local keeps the vouchers on the router. */
  loginMode?: "cloud" | "local";
};

function ipToInt(ip: string) {
  const p = ip.split(".").map(Number);
  if (p.length !== 4 || p.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
  return ((p[0] << 24) | (p[1] << 16) | (p[2] << 8) | p[3]) >>> 0;
}
function intToIp(n: number) {
  return [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join(".");
}

/** "10.10.0.0/16" + "10.10.0.1" -> pool range and the gateway/prefix to assign. */
export function planNetwork(network: string | undefined, gateway: string | undefined) {
  const [base, prefixText] = (network || "10.10.0.0/16").split("/");
  const prefix = Math.min(30, Math.max(8, Number(prefixText) || 16));
  const baseInt = ipToInt(base) ?? ipToInt("10.10.0.0")!;
  const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
  const net = (baseInt & mask) >>> 0;
  const broadcast = (net | (~mask >>> 0)) >>> 0;
  const gw = (gateway && ipToInt(gateway)) || net + 1;
  const poolStart = (net + 2) >>> 0;
  // A /16 would ask a small board for about 65,000 DHCP leases and it will fail or stall.
  // Keep the subnet the owner chose, but hand out at most ~1,000 addresses, ending on .254.
  const poolCap = (net + 1022) >>> 0;
  let poolEnd = (Math.min(broadcast - 1, poolCap)) >>> 0;
  if (poolEnd < poolStart) poolEnd = poolStart;
  return {
    gateway: intToIp(gw as number),
    prefix,
    network: `${intToIp(net)}/${prefix}`,
    poolFrom: intToIp(poolStart),
    poolTo: intToIp(poolEnd),
  };
}

/** The admin port (your computer's cable): empty/invalid = none, and it can never be the ISP port. */
export function mgmtOf(router: ProvisionRouter): string {
  const name = (router.managementPort ?? "").trim();
  if (!/^ether[0-9]+$/.test(name)) return "";
  return name === wanOf(router) ? "" : name;
}

/** The ISP port: ether1 unless a valid other name was given. */
export function wanOf(router: ProvisionRouter): string {
  const name = (router.wanInterface ?? "").trim();
  return /^(ether|sfp|sfp-sfpplus|sfpplus|lte|wlan|wifi|vlan|pppoe-out)[A-Za-z0-9._-]*$/.test(name) ? name : "ether1";
}

// RouterOS strings: escape the characters that would break out of "...".
function q(value: string) {
  return `"${value.replace(/[\\"$\n\r]/g, "")}"`;
}

const IPV4 = /^(?:\d{1,3}\.){3}\d{1,3}$/;
const LOOPBACK = /^(localhost|127\.|0\.0\.0\.0|\[::1\])/;

type LookupSync = (hostname: string, options: { family: number; all: true }) => { address: string }[];

/** IPv4 addresses for a host. An address is returned as itself; a name is resolved on this server. */
function ipv4sOf(host: string): string[] {
  if (IPV4.test(host)) return [host];
  const lookupSync = (dns as unknown as { lookupSync?: LookupSync }).lookupSync;
  if (!lookupSync) return [];
  try {
    return [...new Set(lookupSync(host, { family: 4, all: true }).map((item) => item.address).filter((ip) => IPV4.test(ip)))];
  } catch {
    return [];
  }
}

/** MikroTik's /radius address field accepts an IP, not a name, on most versions. */
function radiusTarget(host: string): { ip: string | null; name: string | null } {
  const clean = host.replace(/[^0-9A-Za-z.:-]/g, "");
  if (IPV4.test(clean)) return { ip: clean, name: null };
  const resolved = ipv4sOf(clean)[0];
  if (resolved) return { ip: resolved, name: null };
  return { ip: null, name: clean };
}


const SWITCH_COMMENT = "HotspotPro internet off";
const ACCESS_LOCK = "HotspotPro access lock";

/** Script stored on the router. Every hour with no "still paid" check-in counts; after 3 days it locks the portal by itself. */
function guardSource() {
  return ':global hpMiss; :if ([:typeof $hpMiss] = "nothing") do={ :set hpMiss 0 }; :set hpMiss ($hpMiss + 1); :if ($hpMiss >= 72) do={ :do { /ip firewall raw enable [find where comment="HotspotPro access lock"] } on-error={ }; :do { /ip hotspot active remove [find] } on-error={ } }';
}

/** When a voucher ends: clear cookies only. Do NOT kick WiFi (that removes signal bars). Phone stays on the saved network and the local login page opens again fast. */
function rosQuoted(source: string) {
  return `"${source.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\$/g, "\\$")}"`;
}

/**
 * Logout clears cookies when time/data ends so the captive portal shows again.
 * Do NOT wipe cookies while a phone is briefly offline (Wi‑Fi toggle) — that killed
 * MAC Cookie auto-reconnect even though the voucher still had days/bandwidth left.
 * Remove any older hotspotpro-reauth scheduler that did that wipe every 5s.
 */
export function hotspotReauthEnsureLines(): string[] {
  return [
    // on-logout is script code; the old named script is no longer used.
    `:do { :if ([:len [/system script find where name=hotspotpro-logout]] > 0) do={ /system script remove [find where name=hotspotpro-logout] } } on-error={ }`,
    logoutApplyLine(),
    // v52: stop wiping MAC cookies for offline phones — keep them until on-logout / voucher remove.
    `:do { /system scheduler remove [find where name=hotspotpro-reauth] } on-error={ }`,
    `:do { /system script remove [find where name=hotspotpro-reauth] } on-error={ }`,
  ];
}

/** Install the offline lock once. Safe to include on every check-in and in the setup script. */
export function accessGuardCommand() {
  return `:if ([:len [/system scheduler find where name=hotspotpro-guard]] = 0) do={ /system script remove [find where name=hotspotpro-guard]; /system script add name=hotspotpro-guard source=${rosQuoted(guardSource())} policy=ftp,reboot,read,write,policy,test comment="HotspotPro"; /system scheduler add name=hotspotpro-guard interval=1h start-time=startup on-event=hotspotpro-guard policy=ftp,reboot,read,write,policy,test comment="HotspotPro" }`;
}

export function accessLockEnsureCommand() {
  const rule = (extra: string) => `/ip firewall raw add chain=prerouting in-interface=hotspotpro-bridge ${extra} comment="${ACCESS_LOCK}" disabled=yes`;
  return `:if ([:len [/ip firewall raw find where comment="${ACCESS_LOCK}"]] = 0) do={ ${rule("action=accept dst-address-type=local")}; ${rule("action=accept dst-address-type=broadcast")}; ${rule("action=drop")} }`;
}

/**
 * The router side of Disconnect / Reconnect: three firewall rules in the RAW table (all disabled until
 * the server says "off") plus a scheduler that asks the server what to do every 30 seconds.
 * Raw rules run before everything else, so when enabled they cut ALL customer traffic, existing connections
 * included, while still letting devices reach the router itself (DHCP, DNS, its login page).
 */
/** What the router runs every 30 seconds. It sends CPU and memory, then downloads the latest instructions. */
export function checkInBody(origin: string, token: string): string {
  const tls = origin.startsWith("https:") ? " check-certificate=no" : "";
  const url = `${origin}/api/provision/${token}/control`;
  // wanip: prefer Multi-WAN DHCP clients (comment HotspotPro WAN), then the original single-WAN client.
  // serial + software-id identify the physical board so the same MikroTik cannot be added twice.
  return `:local hpCpu 0; :local hpFree 0; :local hpTotal 1; :local hpUp ""; :local hpVer ""; :local hpArch ""; :local hpCpuN ""; :local hpActive 0; :local hpUsers ""; :local hpCount 0; :local hpDns ""; :local hpPub ""; :local hpWan ""; :local hpBoard ""; :local hpName ""; :local hpCh ""; :local hpSerial ""; :local hpSwid ""; :local hpPorts ""; :local hpRu ""; :local hpNb ""; :local hpNbN 0; :do { :set hpCpu [/system resource get cpu-load] } on-error={ }; :do { :set hpFree [/system resource get free-memory] } on-error={ }; :do { :set hpTotal [/system resource get total-memory] } on-error={ }; :do { :set hpUp [/system resource get uptime] } on-error={ }; :do { :set hpVer [/system resource get version]; :set hpVer [:pick $hpVer 0 [:find $hpVer " "]] } on-error={ }; :do { :set hpArch [/system resource get architecture-name] } on-error={ }; :do { :set hpCpuN [/system resource get cpu-count] } on-error={ }; :do { :set hpBoard [/system resource get board-name]; :while ([:typeof [:find $hpBoard " "]] = "num") do={ :local p [:find $hpBoard " "]; :set hpBoard ([:pick $hpBoard 0 $p] . "+" . [:pick $hpBoard ($p + 1) [:len $hpBoard]]) } } on-error={ }; :do { :set hpName [/system identity get name]; :while ([:typeof [:find $hpName " "]] = "num") do={ :local p [:find $hpName " "]; :set hpName ([:pick $hpName 0 $p] . "+" . [:pick $hpName ($p + 1) [:len $hpName]]) } } on-error={ }; :do { :set hpCh [/system package update get channel] } on-error={ }; :do { :set hpSerial [/system routerboard get serial-number] } on-error={ }; :do { :set hpSwid [/system license get software-id] } on-error={ }; :do { :foreach i in=[/user find] do={ :set hpRu ($hpRu . "," . [/user get $i name] . ":" . [/user get $i group]) } } on-error={ }; :do { :foreach i in=[/interface ethernet find] do={ :set hpPorts ($hpPorts . "," . [/interface ethernet get $i name]) } } on-error={ }; :do { :foreach i in=[/interface wifi find] do={ :set hpPorts ($hpPorts . "," . [/interface wifi get $i name]) } } on-error={ }; :do { :foreach i in=[/interface wireless find] do={ :set hpPorts ($hpPorts . "," . [/interface wireless get $i name]) } } on-error={ }; :do { :set hpActive [:len [/ip hotspot active find]] } on-error={ }; :do { :foreach i in=[/ip hotspot active find] do={ :if ($hpCount < 40) do={ :set hpUsers ($hpUsers . "," . [/ip hotspot active get $i user]); :set hpCount ($hpCount + 1) } } } on-error={ }; :do { :set hpDns [/ip cloud get dns-name] } on-error={ }; :do { :set hpPub [/ip cloud get public-address] } on-error={ }; :do { :local hpIds [/ip dhcp-client find where comment="HotspotPro WAN"]; :if ([:len $hpIds] > 0) do={ :set hpWan [/ip dhcp-client get [:pick $hpIds 0] address] } } on-error={ }; :do { :if ([:len $hpWan] = 0) do={ :set hpWan [/ip dhcp-client get [find where comment="HotspotPro WAN DHCP Client"] address] } } on-error={ }; :do { :if ([:find $hpWan "/"] >= 0) do={ :set hpWan [:pick $hpWan 0 [:find $hpWan "/"]] } } on-error={ }; :do { :foreach i in=[/ip neighbor find] do={ :if ($hpNbN < 25) do={ :local a ""; :local b ""; :local c ""; :local d ""; :local f ""; :local g ""; :do { :set a [/ip neighbor get $i mac-address] } on-error={ }; :do { :set b [/ip neighbor get $i address] } on-error={ }; :do { :set c [/ip neighbor get $i identity] } on-error={ }; :do { :set d [/ip neighbor get $i board] } on-error={ }; :do { :set f [/ip neighbor get $i platform] } on-error={ }; :do { :set g [:tostr [/ip neighbor get $i interface]] } on-error={ }; :set hpNb ($hpNb . "~" . $a . "!" . $b . "!" . $c . "!" . $d . "!" . $f . "!" . $g); :set hpNbN ($hpNbN + 1) } } } on-error={ }; :do { :while ([:typeof [:find $hpNb " "]] = "num") do={ :local p [:find $hpNb " "]; :set hpNb ([:pick $hpNb 0 $p] . "+" . [:pick $hpNb ($p + 1) [:len $hpNb]]) } } on-error={ }; ${offlineDnsClearCode()}; :local hpUrl "${url}"; :set hpUrl ($hpUrl . "?cpu=" . $hpCpu . "&free=" . $hpFree . "&total=" . $hpTotal . "&up=" . $hpUp . "&ver=" . $hpVer . "&arch=" . $hpArch . "&cpus=" . $hpCpuN . "&board=" . $hpBoard . "&id=" . $hpName . "&ch=" . $hpCh . "&active=" . $hpActive . "&users=" . $hpUsers . "&dns=" . $hpDns . "&pub=" . $hpPub . "&wanip=" . $hpWan . "&serial=" . $hpSerial . "&swid=" . $hpSwid . "&ports=" . $hpPorts . "&rusers=" . $hpRu . "&nb=" . $hpNb); :do { /tool fetch url=$hpUrl dst-path=hotspotpro-control.rsc${tls}; :delay 2s; :local hpCtl "hotspotpro-control.rsc"; :if ([:len [/file find where name="flash/hotspotpro-control.rsc"]] > 0) do={ :set hpCtl "flash/hotspotpro-control.rsc" }; :do { /import file-name=$hpCtl; :put ("HotspotPro: control applied from " . $hpCtl) } on-error={ :log warning "HotspotPro: control import failed — packages/portal may be stale"; :put "HotspotPro: control import failed" } } on-error={ :log warning "HotspotPro: control fetch failed"; :put "HotspotPro: control fetch failed"; ${offlineDnsSetCode()} }`;
}

/** How often the router asks "anything new?" (a few bytes) between full check-ins. */
export const FAST_PUSH_INTERVAL = "2s";

/**
 * Keeps the hotspotpro-ping scheduler on the router: every FAST_PUSH_INTERVAL it fetches
 * /api/provision/<token>/pending (one byte) and runs hotspotpro-control at once when the answer is "1"
 * and no check-in is already running. Site changes (packages, vouchers, dashboard buttons) then reach
 * the router in ~2s instead of waiting for the next full check-in. on-event is only rewritten when it
 * differs, so the router log does not fill up.
 */
export function fastPushLines(origin: string, token: string): string[] {
  const tls = origin.startsWith("https:") ? " check-certificate=no" : "";
  // Also says who is online (count + up to 40 users) so Active Users on the dashboard keeps up in ~2s.
  // It always asks; only starting the check-in waits for one that is still running. (Skipping the whole
  // ping while a check-in ran meant no pings at all once check-ins took most of their 10s slot.)
  // Wi-Fi off/on: a hotspot session outlives a phone leaving Wi-Fi (keepalive 20 minutes, so it is
  // still logged in when it comes back). The Wi-Fi registration table says who is really connected:
  // online users whose device is not on it are sent as away=. A device that is not on the router's own Wi-Fi may
  // be on a cable or on an access point: the bridge knows its port, and forgets it about 5 minutes after it left.
  // (An access point's customers were called away here before, since they are never on the router's own Wi-Fi.)
  const reg = (menu: string) =>
    optionalRos(`:foreach x in=[${menu} registration-table find] do={ :set hpReg ($hpReg . "," . [${menu} registration-table get $x mac-address]) }; :set hpWifi true`, ["hpReg", "hpWifi"]);
  const wifiScan = `:global hpReg ""; :global hpWifi false; ${reg("/interface wifi")}; ${reg("/interface wifiwave2")}; ${reg("/interface wireless")}`;
  // Then it asks what is new. "1": run the check-in. "2<id>": run that one command now, tell how it went, and ask
  // again, so several commands follow each other at once. Each command has its own file: nothing can replace it.
  const api = `${origin}/api/provision/${token}`;
  const out = "hotspotpro-job-out.txt";
  const result = (from: string) => `/tool fetch url=($hb . "/result?ok=" . $hok)${from ? ` src-path=${from} upload=yes http-method=post` : ""} keep-result=no${tls}`;
  const runJob =
    `:local hid [:pick $r 1 [:len $r]]; :local hb ("${api}/job/" . $hid); :local hf ("hpq-" . $hid . ".rsc"); :local hok 1; :local hgot 0; ` +
    `:do { /file remove [find where name=${out}] } on-error={ }; :do { /file remove [find where name="flash/${out}"] } on-error={ }; ` +
    // Left behind by a command that restarted the router.
    `:do { /file remove [find where name~"hpq-"] } on-error={ }; ` +
    `:do { /tool fetch url=$hb dst-path=$hf${tls}; :set hgot 1 } on-error={ }; ` +
    `:if ($hgot = 1) do={ :local hw 0; :while ($hw < 12) do={ :if ([:len [/file find where name=("flash/" . $hf)]] > 0) do={ :set hf ("flash/" . $hf); :set hw 99 } else={ :if ([:len [/file find where name=$hf]] > 0) do={ :set hw 99 } else={ :delay 250ms; :set hw ($hw + 1) } } }; ` +
    `:do { /import file-name=$hf } on-error={ :set hok 0 }; ` +
    `:do { ${result(out)} } on-error={ :do { ${result(`flash/${out}`)} } on-error={ :do { ${result("")} } on-error={ } } }; ` +
    `:do { /file remove [find where name=$hf] } on-error={ }; :set hgo true }`;
  const askLoop =
    `:local hgo true; :local hc 0; :local hask ("?active=" . $n . "&users=" . $u . "&away=" . $a . "&q=1"); ` +
    `:while ($hgo && $hc < 8) do={ :set hgo false; :set hc ($hc + 1); :local r ""; :do { :set r ([/tool fetch url=("${api}/pending" . $hask) output=user as-value${tls}]->"data") } on-error={ }; :set hask "?q=1"; ` +
    `:if ([:pick $r 0 1] = "2" && [:len $r] > 4) do={ ${runJob} }; ` +
    `:if ([:pick $r 0 1] = "1" && [:len [/system script job find where script=hotspotpro-control]] = 0) do={ /system script run hotspotpro-control } }`;
  const event = `${wifiScan}; :local k $hpWifi; :if ([:len [/interface bridge find where name=hotspotpro-bridge]] > 0) do={ :set k true }; :local n 0; :local u ""; :local a ""; :do { :foreach i in=[/ip hotspot active find] do={ :set n ($n + 1); :local nm [/ip hotspot active get $i user]; :if ($n <= 40) do={ :set u ($u . "," . $nm) }; :if ($k && $n <= 40) do={ :local m ""; :do { :set m [/ip hotspot active get $i mac-address] } on-error={ }; :if ([:len $m] > 0 && [:typeof [:find $hpReg $m]] = "nil" && [:len $a] < 600) do={ :local w 0; :do { :foreach b in=[/interface bridge host find where mac-address=$m and local=no] do={ :local p ""; :do { :set p [/interface bridge host get $b on-interface] } on-error={ :do { :set p [/interface bridge host get $b interface] } on-error={ } }; :if (!($p ~ "^(wifi|wlan)")) do={ :set w 1 } } } on-error={ :set w 1 }; :if ($w = 0) do={ :set a ($a . "," . $nm) } } } } } on-error={ }; ${askLoop}`;
  const q = rosQuoted(event);
  return [
    `# HotspotPro fast push (site changes reach the router in ~${FAST_PUSH_INTERVAL})`,
    `:do { :if ([:len [/system scheduler find where name=hotspotpro-ping]] = 0) do={ /system scheduler add name=hotspotpro-ping interval=${FAST_PUSH_INTERVAL} start-time=startup policy=ftp,reboot,read,write,policy,test comment="HotspotPro fast push" on-event=${q} } else={ :if ([/system scheduler get [find where name=hotspotpro-ping] on-event] != ${q}) do={ /system scheduler set [find where name=hotspotpro-ping] on-event=${q} interval=${FAST_PUSH_INTERVAL} disabled=no } } } on-error={ :log warning "HotspotPro: fast push scheduler could not be set" }`,
  ];
}

/**
 * Sites each customer visits (Vouchers → usage detail). Two pieces on the router:
 *  1. Traffic Flow (NetFlow v5) sends "this device exchanged N bytes with that address" to the server
 *     (UDP flowPort on flowHost, the same public address as RADIUS).
 *  2. The hotspotpro-sites scheduler, every minute, posts who is online (voucher | device address | MAC)
 *     and the router's DNS cache (name = address), so addresses can be turned into site names.
 * Only rewritten when different, like the fast push scheduler.
 */
export function siteReportLines(origin: string, token: string, flowHost: string | null, flowPort: number): string[] {
  const tls = origin.startsWith("https:") ? " check-certificate=no" : "";
  const lines: string[] = [`# HotspotPro sites visited (per voucher)`];
  if (flowHost && /^(?:\d{1,3}\.){3}\d{1,3}$/.test(flowHost)) {
    // Parsed at run time (optionalRos): a RouterOS that words these menus differently must not stop the check-in.
    lines.push(
      optionalRos(`:if ([/ip traffic-flow get enabled] != true) do={ /ip traffic-flow set enabled=yes; :do { /ip traffic-flow set interfaces=all active-flow-timeout=1m inactive-flow-timeout=15s } on-error={ } }`),
      // This menu takes no comment (one stops the whole command), so ours is known by its address. Never more than a few.
      optionalRos(`:local hpN 0; :local hpAll 0; :foreach i in=[/ip traffic-flow target find] do={ :set hpAll ($hpAll + 1); :do { :if ([:typeof [:find [:tostr [/ip traffic-flow target get $i dst-address]] "${flowHost}"]] != "nil") do={ :set hpN ($hpN + 1) } } on-error={ } }; :if ($hpN = 0 && $hpAll < 4) do={ /ip traffic-flow target add dst-address=${flowHost} port=${flowPort} }`),
    );
  }
  // Whether traffic sending is on, and to how many places: without it no site can ever show, so the server must know.
  const flowState = optionalRos(`:local n 0; :foreach i in=[/ip traffic-flow target find] do={ :set n ($n + 1) }; :set hpFlow ([:tostr [/ip traffic-flow get enabled]] . "," . $n)`, ["hpFlow"]);
  const event =
    `:global hpFlow "none"; ${flowState}; ` +
    `:local u ""; :do { :foreach i in=[/ip hotspot active find] do={ :if ([:len $u] < 6000) do={ :set u ($u . [/ip hotspot active get $i user] . "|" . [/ip hotspot active get $i address] . "|" . [/ip hotspot active get $i mac-address] . ";") } } } on-error={ }; ` +
    `:local d ""; :do { :foreach i in=[/ip dns cache all find where (type="A" or type="CNAME")] do={ :if ([:len $d] < 30000) do={ :set d ($d . [/ip dns cache all get $i name] . "=" . [/ip dns cache all get $i data] . ";") } } } on-error={ }; ` +
    `:if ([:len $u] > 0) do={ :do { /tool fetch url="${origin}/api/provision/${token}/sites" http-method=post http-data=("u=" . $u . "&f=" . $hpFlow . "&d=" . $d) keep-result=no${tls} } on-error={ } }`;
  const q = rosQuoted(event);
  lines.push(
    `:do { :if ([:len [/system scheduler find where name=hotspotpro-sites]] = 0) do={ /system scheduler add name=hotspotpro-sites interval=1m start-time=startup policy=ftp,reboot,read,write,policy,test comment="HotspotPro sites visited" on-event=${q} } else={ :if ([/system scheduler get [find where name=hotspotpro-sites] on-event] != ${q}) do={ /system scheduler set [find where name=hotspotpro-sites] on-event=${q} interval=1m disabled=no } } } on-error={ :log warning "HotspotPro: sites scheduler could not be set" }`,
  );
  return lines;
}

/** Open or close WinBox from outside the shop. Off keeps it on the admin port only. */
/**
 * Accept rule on the ISP port only, written once. Rules from older versions that accepted the port on
 * EVERY interface (customers included) — or sit on a port that is no longer the ISP port — are removed.
 * Never delete + re-add on each check-in: re-adding with place-before=0 used to push the accept above
 * "block WinBox from customers".
 */
function wanAcceptLines(comment: string, port: string, match: string): string[] {
  return [
    `:do { /ip firewall filter remove [find where comment="${comment}" && in-interface!=${port}] } on-error={ }`,
    `:do { :if ([:len [/ip firewall filter find where comment="${comment}" && in-interface=${port}]] = 0) do={ /ip firewall filter add chain=input action=accept ${match} in-interface=${port} comment="${comment}" place-before=0 } } on-error={ }`,
  ];
}

/** Customers on the hotspot bridge must never reach WinBox. Kept as the first input rule. */
function blockCustomerWinboxLines(): string[] {
  const comment = "HotspotPro block WinBox from customers";
  return [
    `:do { :if ([:len [/ip firewall filter find where comment="${comment}"]] = 0) do={ /ip firewall filter add chain=input action=drop in-interface=hotspotpro-bridge protocol=tcp dst-port=8291 comment="${comment}" place-before=0 } else={ :local hpFirst [:pick [/ip firewall filter find where chain=input && dynamic=no] 0]; :local hpBlock [:pick [/ip firewall filter find where comment="${comment}"] 0]; :if ($hpFirst != $hpBlock) do={ /ip firewall filter move $hpBlock destination=$hpFirst } } } on-error={ }`,
  ];
}

/**
 * Open or close WinBox from outside the shop. Off keeps it on the admin port only.
 * waitForWg: the one-off setup script may wait (up to ~72s) for Back To Home to produce its WireGuard
 * file. The check-in must never wait — it runs every 10s (1s while jobs wait), and a 72s wait made
 * check-ins pile up on routers without Back To Home.
 */
export function remoteWinboxLines(enabled: boolean, origin: string, token: string, sameNetwork = false, wan = "ether1", waitForWg = false): string[] {
  const port = /^(ether|sfp|sfp-sfpplus|sfpplus|lte|wlan|wifi|vlan|pppoe-out)[A-Za-z0-9._-]*$/.test(wan) ? wan : "ether1";
  if (!enabled) {
    const lines = [
      `:do { /ip firewall filter remove [find where comment="HotspotPro remote WinBox"] } on-error={ }`,
      `:do { /ip firewall filter remove [find where comment="HotspotPro remote WebFig"] } on-error={ }`,
      `:do { /ip firewall filter remove [find where comment="HotspotPro remote API"] } on-error={ }`,
      `:do { /ip firewall nat remove [find where comment="HotspotPro device page"] } on-error={ }`,
      `:do { /ip hotspot walled-garden ip remove [find where comment="HotspotPro device page"] } on-error={ }`,
      `:do { /ip service set api available-from=192.168.88.0/24 disabled=no } on-error={ }`,
      `:do { /ip service set www available-from=192.168.88.0/24 disabled=no } on-error={ }`,
      `:do { :if ([/ip cloud get back-to-home-vpn] = "enabled") do={ :execute script={/ip cloud set back-to-home-vpn=revoked-and-disabled} } } on-error={ }`,
    ];
    if (sameNetwork) {
      lines.push(
        `:do { /ip service set winbox available-from=192.168.0.0/16,10.0.0.0/8,172.16.0.0/12 disabled=no } on-error={ }`,
        `:do { :if ([:len [/ip firewall address-list find where list=hotspotpro-private address=192.168.0.0/16]] = 0) do={ /ip firewall address-list add list=hotspotpro-private address=192.168.0.0/16 } } on-error={ }`,
        `:do { :if ([:len [/ip firewall address-list find where list=hotspotpro-private address=10.0.0.0/8]] = 0) do={ /ip firewall address-list add list=hotspotpro-private address=10.0.0.0/8 } } on-error={ }`,
        `:do { :if ([:len [/ip firewall address-list find where list=hotspotpro-private address=172.16.0.0/12]] = 0) do={ /ip firewall address-list add list=hotspotpro-private address=172.16.0.0/12 } } on-error={ }`,
        `:do { :if ([:len [/ip firewall filter find where comment="HotspotPro block WinBox from customers"]] = 0) do={ /ip firewall filter add chain=input action=drop in-interface=hotspotpro-bridge protocol=tcp dst-port=8291 comment="HotspotPro block WinBox from customers" place-before=0 } } on-error={ }`,
        `:do { :if ([:len [/ip firewall filter find where comment="HotspotPro WinBox from ISP network"]] = 0) do={ /ip firewall filter add chain=input action=accept in-interface=${port} src-address-list=hotspotpro-private protocol=tcp dst-port=8291 comment="HotspotPro WinBox from ISP network" place-before=0 } } on-error={ }`,
      );
    } else {
      lines.push(`:do { /ip service set winbox available-from=192.168.88.0/24 disabled=no } on-error={ }`);
    }
    return lines;
  }
  const lines = [
    // Public WinBox + WebFig: cloud DDNS when the ISP gives a real address, Back To Home VPN when it does not.
    // Cloud / Back To Home can ask y/N in the terminal — :execute never waits for the keyboard.
    `:do { :execute script={/ip cloud set ddns-enabled=yes update-time=yes} } on-error={ :do { /ip cloud set ddns-enabled=yes update-time=yes } on-error={ } }`,
    `:do { :if ([/ip cloud get back-to-home-vpn] != "enabled") do={ :execute script={/ip cloud set back-to-home-vpn=enabled} } } on-error={ }`,
    `:do { /ip service set winbox available-from=0.0.0.0/0 disabled=no } on-error={ }`,
    // WebFig so the owner can open the router in a browser without installing WinBox.
    `:do { /ip service set www available-from=0.0.0.0/0 disabled=no } on-error={ }`,
    `:do { /ip service set api port=8728 available-from=192.168.88.0/24,192.168.216.0/24 disabled=no } on-error={ }`,
    // ISP port only — the old any-interface accepts also let hotspot customers reach WinBox/WebFig.
    ...wanAcceptLines("HotspotPro remote WinBox", port, "protocol=tcp dst-port=8291"),
    ...wanAcceptLines("HotspotPro remote WebFig", port, "protocol=tcp dst-port=80"),
    // Back To Home tunnel → API. Written once instead of delete + re-add every check-in.
    `:do { :if ([:len [/ip firewall filter find where comment="HotspotPro remote API"]] = 0) do={ /ip firewall filter add chain=input action=accept protocol=tcp dst-port=8728 src-address=192.168.216.0/24 comment="HotspotPro remote API" place-before=0 } } on-error={ }`,
  ];
  if (origin) {
    const tls = origin.startsWith("https:") ? " check-certificate=no" : "";
    const post = `${origin}/api/provision/${token}/winbox`;
    // Back To Home: upload the client conf to the site (file upload + raw http-data fallback) so
    // the laptop can download WireGuard. Setup waits for MikroTik cloud; the check-in reads once
    // and simply tries again next time.
    const tries = waitForWg ? 24 : 1;
    lines.push(
      `:do { :local hpWg ""; :local hpTry 0; :global hpWgSent; :while ($hpTry < ${tries}) do={ :do { :set hpWg [/ip cloud get vpn-wireguard-client-config] } on-error={ }; :set hpTry ($hpTry + 1); :if ([:len $hpWg] > 20) do={ :set hpTry ${tries} } else={ :if ($hpTry < ${tries}) do={ :delay 3s } } }; :if ([:len $hpWg] > 20) do={ :if ($hpWgSent != $hpWg) do={ :local hpUp 0; :do { /file remove [find where name=hotspotpro-wg.conf] } on-error={ }; :do { /file add name=hotspotpro-wg.conf contents=$hpWg } on-error={ }; :do { /tool fetch url="${post}" src-path=hotspotpro-wg.conf upload=yes http-method=post keep-result=no${tls}; :set hpUp 1 } on-error={ }; :if ($hpUp = 0) do={ :do { /tool fetch url="${post}" http-method=post http-data=$hpWg keep-result=no${tls}; :set hpUp 1 } on-error={ } }; :if ($hpUp = 1) do={ :set hpWgSent $hpWg } } } } on-error={ }`,
    );
  }
  lines.push(...blockCustomerWinboxLines());
  return lines;
}

export function internetSwitchCommands(origin: string, token: string): string[] {
  const source = checkInBody(origin, token).replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\$/g, "\\$");
  const rule = (extra: string) => `/ip firewall raw add chain=prerouting in-interface=hotspotpro-bridge ${extra} comment="${SWITCH_COMMENT}" disabled=yes`;
  return [
    `/ip firewall raw remove [find where comment="${SWITCH_COMMENT}"]`,
    rule("action=accept dst-address-type=local"),
    rule("action=accept dst-address-type=broadcast"),
    rule("action=drop"),
    `/system script remove [find where name=hotspotpro-control]`,
    // Without policy the scheduler is not allowed to download, so the router would never check in.
    `/system script add name=hotspotpro-control source="${source}" policy=ftp,reboot,read,write,policy,test comment="HotspotPro"`,
    `/system scheduler remove [find where name=hotspotpro-control]`,
    `/system scheduler add name=hotspotpro-control interval=${CHECKIN_INTERVAL} start-time=startup on-event=hotspotpro-control policy=ftp,reboot,read,write,policy,test comment="HotspotPro"`,
    `/ip firewall raw remove [find where comment="${ACCESS_LOCK}"]`,
    `/ip firewall raw add chain=prerouting in-interface=hotspotpro-bridge action=accept dst-address-type=local comment="${ACCESS_LOCK}" disabled=yes`,
    `/ip firewall raw add chain=prerouting in-interface=hotspotpro-bridge action=accept dst-address-type=broadcast comment="${ACCESS_LOCK}" disabled=yes`,
    `/ip firewall raw add chain=prerouting in-interface=hotspotpro-bridge action=drop comment="${ACCESS_LOCK}" disabled=yes`,
    accessGuardCommand(),
  ];
}

/** A small stand-alone script that adds just the internet switch to a router that was set up before it existed. */
export function buildInternetSwitchSetup(input: { router: ProvisionRouter; origin: string; token: string }): string {
  const { router, origin, token } = input;
  const lines = [
    `# HotspotPro: add Disconnect / Reconnect support to ${router.name.replace(/[\r\n]/g, " ")}`,
    `# Generated ${new Date().toISOString()} — safe to run again.`,
  ];
  if (router.hotspotEnabled === false) {
    lines.push(`:log warning "HotspotPro: this router has no hotspot, so Disconnect / Reconnect does not apply."`);
    return lines.join("\n") + "\n";
  }
  for (const command of internetSwitchCommands(origin, token)) {
    const quiet = command.includes(" remove ");
    const label = command.replace(/[\\"$]/g, "").slice(0, 60);
    lines.push(quiet ? `:do { ${command} } on-error={ }` : `:do { ${command} } on-error={ :log warning "HotspotPro disconnect-switch step failed: ${label}" }`);
  }
  lines.push(`:do { /system script run hotspotpro-control } on-error={ }`);
  lines.push(`:log info "HotspotPro disconnect-switch installed"`);
  return lines.join("\n") + "\n";
}

/** Name of the stored script whose source is the setup version this router last completed. */
export const SETUP_MARK = "hotspotpro-setup-version";

/** Record SETUP_VERSION on the router so it survives a reboot. */
export function setupVersionMarkLines(): string[] {
  return [
    `:do { /system script remove [find where name=${SETUP_MARK}] } on-error={ }`,
    `:do { /system script add name=${SETUP_MARK} source="${SETUP_VERSION}" comment="HotspotPro setup version" } on-error={ }`,
  ];
}

export function buildProvisionScript(input: {
  router: ProvisionRouter;
  origin: string;
  token: string;
  wireless?: boolean;
  ssid?: string;
  existing: boolean;
  /** Where customers' phones open the portal page (the website, not the backend). Defaults to origin. */
  portalOrigin?: string;
  /** Login the site shows under General Information. Created on the router after the hotspot exists. */
  apiPassword?: string;
  radius?: { host: string; secret: string; authPort: number; acctPort: number };
}): string {
  const { router, origin, token, ssid, radius } = input;
  const portalBase = input.portalOrigin || origin;
  const host = (() => {
    try {
      return new URL(origin).hostname;
    } catch {
      return "";
    }
  })();
  const lines: string[] = [];
  const add = (line: string) => lines.push(line);
  const plain = (message: string) => message.replace(/[\r\n"\\$]/g, " ").replace(/\s+/g, " ").trim().slice(0, 180);
  // Printed in the WinBox terminal so the person pasting the command can watch each step.
  let stageNo = 0;
  const say = (message: string) => {
    const text = plain(message);
    if (text) add(`:put "${text}"`);
  };
  const stage = (message: string) => {
    stageNo += 1;
    say(`---------- Step ${stageNo}: ${message} ----------`);
  };
  // Every step is allowed to fail without stopping the script (a step that was
  // already done, or a feature this model doesn't have), but each failure is
  // counted and logged on the router, and the count is reported to HotspotPro
  // at the end so a half-configured router is not shown as healthy.
  const safe = (command: string, quiet = false, done?: string) => {
    const label = command.replace(/[\\"$]/g, "").slice(0, 60);
    const ok = done ? `; :put "${plain(done)}"` : "";
    add(
      quiet
        ? `:do { ${command}${ok} } on-error={ }`
        : `:do { ${command}${ok} } on-error={ :set hpFails ($hpFails + 1); :log warning "HotspotPro step failed: ${label}"; :put "HotspotPro: one step had a problem and was skipped. Setup continues." }`,
    );
  };

  add(`# HotspotPro provisioning script for ${router.name.replace(/[\r\n]/g, " ")}`);
  add(`# HotspotPro login: ${router.loginMode === "local" ? "local" : "cloud"}`);
  add(`# Generated ${new Date().toISOString()} — safe to run again.`);
  add(`:local hpFails 0`);
  add(`:local hpDm ""`);
  add(`:local hpWan ""`);
  add(`:local hpNet ""`);
  add(`:local hpDir "hotspot"`);
  add(`:local hpLast ""`);
  add(`:global hpKeep ""`);
  say("==========================================");
  say("HotspotPro setup is starting...");
  say("Watch each step below in this terminal.");
  say("==========================================");
  stage("Checking RouterOS version");
  add(`:do { :local v [/system resource get version]; :put ("RouterOS version check passed: " . $v) } on-error={ :put "RouterOS version could not be read. Setup continues." }`);
  // Device mode is a separate short command. Calling it here asks for a restart before the hotspot exists.
  // The port this WinBox is using must stay where it is. Moving it drops the
  // terminal, and a dropped terminal stops the import, so the command has to be pasted again.
  add(`:do { :local hpMe ""; :local hpMac ""; :local hpId ""; :foreach u in=[/user active find] do={ :local v [/user active get $u via]; :if ($v = "winbox" || $v = "mac-winbox" || $v = "telnet" || $v = "ssh") do={ :set hpMe [/user active get $u address] } }; :if ([:len $hpMe] > 0) do={ :if ([:typeof [:find $hpMe "."]] = "num") do={ :do { :set hpMac [/ip arp get [find where address=$hpMe] mac-address] } on-error={ } } else={ :set hpMac $hpMe } }; :if ([:len $hpMac] > 0) do={ :do { :set hpId [/interface bridge host find where mac-address=$hpMac]; :if ([:len $hpId] > 0) do={ :do { :set hpKeep [/interface bridge host get $hpId interface] } on-error={ }; :if ([:len $hpKeep] = 0) do={ :do { :set hpKeep [/interface bridge host get $hpId on-interface] } on-error={ } } } } on-error={ } }; :if ([:len $hpKeep] > 0) do={ :put ("HotspotPro: WinBox is on " . $hpKeep . ". That port stays where it is, so this window stays connected.") } else={ :put "HotspotPro: the admin port stays connected." } } on-error={ }`);
  const wan = wanOf(router);
  const mgmt = mgmtOf(router);
  const keepPort = (port: string) => {
    const name = port.replace(/[^A-Za-z0-9._-]/g, "");
    if (!name) return;
    add(`:do { :if ($hpKeep != "${name}") do={ /interface bridge port remove [find where interface=${name}]; /interface bridge port add bridge=hotspotpro-bridge interface=${name} comment="HotspotPro" } else={ :put "HotspotPro: ${name} is left alone so WinBox stays connected." } } on-error={ }`);
  };

  // MikroTik sends this name as NAS-Identifier on every RADIUS packet. Accounting and Disconnect match the router by it.
  stage("Setting the router name");
  say("Setting the router name...");
  safe(`/system identity set name=${q(router.name)}`, false, "Router name set");

  // WAN
  // The ISP port gets its address by DHCP (ether1 unless the owner chose another port).
  // A new MikroTik keeps that port inside the factory bridge, and a DHCP client on a bridge port never gets an address.
  stage(`Setting the internet port ${wan}`);
  say(`Setting the internet port ${wan}...`);
  if (!input.existing) add(`:do { :if ($hpKeep != "${wan}") do={ /interface bridge port remove [find where interface=${wan}]; :put "Internet port ${wan} can take an address from the ISP." } else={ :put "HotspotPro: WinBox is using ${wan}, so that cable stays as it is." } } on-error={ }`);
  safe(`/ip dhcp-client add interface=${wan} disabled=no use-peer-dns=yes use-peer-ntp=yes add-default-route=yes comment="HotspotPro WAN DHCP Client"`, true, `DHCP client added on ${wan}`);
  safe(`/ip dhcp-client set [find where interface=${wan}] disabled=no use-peer-dns=yes use-peer-ntp=yes add-default-route=yes`, false, `DHCP client is on ${wan}`);
  stage("Configuring DNS, API, and security");
  say("Configuring DNS...");
  safe(`/ip dns set allow-remote-requests=yes servers=8.8.8.8,1.1.1.1`, false, "DNS configured");
  say("Configuring API and services...");
  safe(`/ip service set telnet disabled=yes`, true);
  safe(`/ip service set ftp disabled=yes`, true);
  safe(`/ip service set api-ssl disabled=yes`, true);
  safe(`/ip service set api port=8728 available-from=192.168.88.0/24 disabled=no`, true, "API service is on port 8728");
  say("Security settings configured");
  // Voucher time limits depend on the router's clock.
  say("Setting the clock...");
  // NTP/timezone via :execute — never wait for keyboard if RouterOS asks to confirm.
  add(`:do { :execute script={:do { /system ntp client set enabled=yes } on-error={ }; :do { /system ntp client servers add address=pool.ntp.org } on-error={ }; :do { /system clock set time-zone-name=${region().timezone} } on-error={ }} } on-error={ }`);
  say("Clock service turned on");
  // The login pages and the "I'm finished" call need this port to have an address first.
  if (!input.existing) {
    say(`Waiting for the internet cable on ${wan}...`);
    add(`:do { :local hpWait 0; :while ($hpWait < 8 && [/ip dhcp-client get [find where interface=${wan}] status] != "bound") do={ :delay 2s; :set hpWait ($hpWait + 1) } } on-error={ }`);
    say("Internet port checked.");
  }

  if (router.adminFromWan !== false) {
    // The factory firewall only lets the LAN talk to the router. This opens WinBox (port 8291) for PRIVATE addresses only
    // (192.168.x.x, 10.x.x.x, 172.16-31.x.x) arriving on the ISP port, and lets WinBox find the router by name/MAC on that network.
    // It stays password-protected; nothing is opened to the public internet.
    add(`# --- WinBox from the private network on ${wan}`);
    say(`Opening WinBox for the private network on ${wan}...`);
    for (const cidr of ["192.168.0.0/16", "10.0.0.0/8", "172.16.0.0/12"]) {
      safe(`/ip firewall address-list remove [find where list=hotspotpro-private address=${cidr}]`, true);
      safe(`/ip firewall address-list add list=hotspotpro-private address=${cidr}`, true);
    }
    safe(`/ip firewall filter remove [find where comment="HotspotPro WinBox from ISP network"]`, true);
    safe(`/ip firewall filter add chain=input action=accept in-interface=${wan} src-address-list=hotspotpro-private protocol=tcp dst-port=8291 comment="HotspotPro WinBox from ISP network" place-before=0`, true);
    safe(`/ip service set winbox available-from=192.168.0.0/16,10.0.0.0/8,172.16.0.0/12 disabled=no`, true, "WinBox is open on this network");
    add(`:do { :if ([:len [/ip firewall filter find where comment="HotspotPro WinBox from ISP network"]] = 0) do={ /ip firewall filter add chain=input action=accept in-interface=${wan} src-address-list=hotspotpro-private protocol=tcp dst-port=8291 comment="HotspotPro WinBox from ISP network" } } on-error={ :set hpFails ($hpFails + 1); :log warning "HotspotPro step failed: WinBox firewall rule" }`);
    safe(`/interface list add name=hotspotpro-admin include=LAN`, true);
    safe(`/interface list member add list=hotspotpro-admin interface=${wan}`, true);
    safe(`/tool mac-server set allowed-interface-list=hotspotpro-admin`, true);
    safe(`/tool mac-server mac-winbox set allowed-interface-list=hotspotpro-admin`, true);
    safe(`/ip neighbor discovery-settings set discover-interface-list=hotspotpro-admin`, true);
    say("WinBox access from the private network is set.");
  }
  // Remote WinBox + Back To Home WireGuard are part of the default setup script (not optional).
  // The tunnel file is uploaded to HotspotPro once; later remote enable reuses it.
  for (const line of remoteWinboxLines(true, origin, token, false, wan, true)) add(line);
  stage("Preparing remote WinBox and WireGuard");
  say("Remote WinBox and the WireGuard tunnel are part of this setup. The site stores the tunnel so you do not set it up again.");
  add(`:do { :delay 2s } on-error={ }`);

  let hotspotNetwork = "";
  let hotspotGateway = "";
  if (router.hotspotEnabled !== false) {
    let plan = planNetwork(router.hotspotNetwork, router.hotspotGatewayIp);
    // The hotspot network must not contain the server's own address, or the router could never reach the server again.
    const serverIp = /^\d+\.\d+\.\d+\.\d+$/.test(host) ? ipToInt(host) : null;
    const inside = (p: typeof plan) => {
      const [base, pf] = p.network.split("/");
      const mask = (0xffffffff << (32 - Number(pf))) >>> 0;
      return serverIp !== null && ((serverIp & mask) >>> 0) === ((ipToInt(base) ?? 0) & mask) >>> 0;
    };
    if (inside(plan) || (mgmt && plan.network.startsWith("192.168.88."))) {
      const alt = planNetwork("10.77.0.0/16", undefined);
      add(`# NOTE: ${plan.network} contains the server address ${host}, so ${alt.network} is used for the hotspot instead.`);
      plan = alt;
    }
    hotspotNetwork = plan.network;
    hotspotGateway = plan.gateway;
    // Routers with a "flash" folder keep their files there; the hotspot pages go with them.
    add(`:do { :if ([:len [/file find where name="flash"]] > 0) do={ :set hpDir "flash/hotspot" } } on-error={ }`);
    const autoLast = router.lastPortFree === true && !input.existing;
    if (autoLast) {
      add(`:do { :local hpCount 0; :local hpMax 0; :set hpLast ""; :foreach p in=[/interface ethernet find] do={ :set hpCount ($hpCount + 1); :local n [/interface ethernet get $p name]; :if ([:pick $n 0 5] = "ether") do={ :local num [:tonum [:pick $n 5 [:len $n]]]; :if ($num > $hpMax) do={ :set hpMax $num; :set hpLast $n } } }; :if ($hpLast = "${wan}" || [:len $hpLast] = 0) do={ :set hpLast ""; :put ("This router has " . $hpCount . " ethernet ports. Internet uses ${wan}. The last port joins the hotspot.") } else={ :put ("This router has " . $hpCount . " ethernet ports. Internet uses ${wan}. The last port " . $hpLast . " stays free.") } } on-error={ :put "Could not count the ethernet ports. Setup continues." }`);
      add(`:do { :if ([:len $hpLast] > 0 && $hpKeep != $hpLast) do={ :if ([:len [/ip address find where address="192.168.88.1/24"]] = 0) do={ /interface bridge add name=hotspotpro-admin comment="HotspotPro admin"; /interface bridge port remove [find where interface=$hpLast]; /interface bridge port add bridge=hotspotpro-admin interface=$hpLast comment="HotspotPro admin"; /ip address add address=192.168.88.1/24 interface=hotspotpro-admin comment="HotspotPro admin"; /ip pool add name=hotspotpro-admin-pool ranges=192.168.88.10-192.168.88.60; /ip dhcp-server network add address=192.168.88.0/24 gateway=192.168.88.1 dns-server=192.168.88.1 comment="HotspotPro admin"; /ip dhcp-server add name=hotspotpro-admin-dhcp interface=hotspotpro-admin address-pool=hotspotpro-admin-pool disabled=no; /interface list member add list=LAN interface=hotspotpro-admin comment="HotspotPro admin"; :put ("The last port " . $hpLast . " is free for your computer.") } else={ :put ("The last port " . $hpLast . " stays free.") } } else={ :if ([:len $hpLast] > 0) do={ :put ("WinBox is on " . $hpLast . ", so that port stays where it is.") } } } on-error={ :set hpFails ($hpFails + 1); :put "HotspotPro: the free port step had a problem and was skipped. Setup continues." }`);
    }
    if (mgmt && !input.existing && !autoLast) {
      // Your computer keeps its own small network, outside the hotspot. A factory-default router already has one
      // (192.168.88.1/24); a blank router gets one now. Either way this port is never touched, so you never lose the connection.
      add(`# --- Admin port ${mgmt}: stays outside the hotspot (your computer)`);
      say(`Keeping ${mgmt} as the admin port for your computer...`);
      add(`:do { :if ([:len [/ip address find where address="192.168.88.1/24"]] = 0 && $hpKeep != "${mgmt}") do={ /interface bridge add name=hotspotpro-admin comment="HotspotPro admin"; /interface bridge port remove [find where interface=${mgmt}]; /interface bridge port add bridge=hotspotpro-admin interface=${mgmt} comment="HotspotPro admin"; /ip address add address=192.168.88.1/24 interface=hotspotpro-admin comment="HotspotPro admin"; /ip pool add name=hotspotpro-admin-pool ranges=192.168.88.10-192.168.88.60; /ip dhcp-server network add address=192.168.88.0/24 gateway=192.168.88.1 dns-server=192.168.88.1 comment="HotspotPro admin"; /ip dhcp-server add name=hotspotpro-admin-dhcp interface=hotspotpro-admin address-pool=hotspotpro-admin-pool disabled=no; /interface list member add list=LAN interface=hotspotpro-admin comment="HotspotPro admin"; :put "Admin port ${mgmt} is ready." } else={ :put "Admin port ${mgmt} stays connected." } } on-error={ :set hpFails ($hpFails + 1); :log warning "HotspotPro step failed: admin port setup"; :put "HotspotPro: the admin port step had a problem and was skipped. Setup continues." }`);
    }
    add(`# --- Hotspot network ${plan.network}`);
    stage(`Preparing the hotspot network ${plan.network}`);
    say(`Preparing the hotspot network ${plan.network}...`);
    // Soft update when HotspotPro is already live: never tear down the bridge, DHCP, hotspot
    // server, or gateway — that would drop people already online. Only create missing pieces.
    add(`:global hpLive 0`);
    add(`:do { :if ([:len [/ip hotspot find where name=hotspotpro]] > 0) do={ :set hpLive 1; :put "HotspotPro: updating in place — people already on WiFi stay connected." } } on-error={ }`);
    add(`:do { :if ($hpLive = 0) do={ :do { /ip dhcp-server remove [find where name=hotspotpro-dhcp] } on-error={ }; :do { /ip dhcp-server network remove [find where comment="HotspotPro"] } on-error={ }; :do { /ip pool remove [find where name=hotspotpro-pool] } on-error={ }; :do { /ip address remove [find where comment="HotspotPro" interface=hotspotpro-bridge] } on-error={ }; :do { /ip firewall nat remove [find where comment="HotspotPro NAT"] } on-error={ }; :do { /radius remove [find where comment="HotspotPro"] } on-error={ }; :do { /ip hotspot walled-garden ip remove [find where comment="HotspotPro"] } on-error={ }; :do { /ip hotspot walled-garden remove [find where comment="HotspotPro"] } on-error={ } } } on-error={ }`);
    add(`:do { :if ([:len [/interface bridge find where name=hotspotpro-bridge]] > 0) do={ :put "Bridge may already exist, continuing..." } } on-error={ }`);
    safe(`/interface bridge add name=hotspotpro-bridge comment="HotspotPro: guest bridge"`, true);
    safe(`/interface bridge set [find where name=hotspotpro-bridge] comment="HotspotPro: guest bridge"`, true);
    if (router.adminFromWan !== false) {
      safe(`/ip firewall filter remove [find where comment="HotspotPro block WinBox from customers"]`, true);
      safe(`/ip firewall filter add chain=input action=drop in-interface=hotspotpro-bridge protocol=tcp dst-port=8291 comment="HotspotPro block WinBox from customers" place-before=0`, true, "Customers cannot open WinBox");
    }
    if (!input.existing) {
      // A new MikroTik ships with its ethernet ports already inside the factory bridge. A port can only
      // be in one bridge, so take each one out, then add it to ours. The internet port and the free
      // last port stay out. The count is whatever this router actually has.
      if (!autoLast) {
        for (const port of ["ether1", "ether2", "ether3", "ether4", "ether5"].filter((p) => p !== wan && p !== mgmt)) keepPort(port);
      }
      const skipWan = wan.replace(/[^A-Za-z0-9._-]/g, "") || "ether1";
      const skipMgmt = !autoLast && mgmt ? ` && $n != "${mgmt.replace(/[^A-Za-z0-9._-]/g, "")}"` : "";
      add(`:do { :foreach p in=[/interface ethernet find] do={ :local n [/interface ethernet get $p name]; :if ($n != "${skipWan}"${skipMgmt} && $n != $hpLast && $n != $hpKeep) do={ :do { /interface bridge port remove [find where interface=$n] } on-error={ }; :do { /interface bridge port add bridge=hotspotpro-bridge interface=$n comment="HotspotPro" } on-error={ } } } } on-error={ }`);
      say("Ethernet ports added to the hotspot bridge.");
    }
    // The factory firewall only lets "LAN" interfaces talk to the router (DHCP, DNS, login page).
    safe(`/interface list member add list=LAN interface=hotspotpro-bridge`, true);
    say(`Assigning gateway ${plan.gateway}...`);
    safe(`/ip address add address=${plan.gateway}/${plan.prefix} interface=hotspotpro-bridge comment="HotspotPro"`, true);
    safe(`/ip address set [find where comment="HotspotPro" interface=hotspotpro-bridge] address=${plan.gateway}/${plan.prefix}`, false, "Gateway IP assigned");
    say("Creating the address pool...");
    add(`:do { :if ([:len [/ip pool find where name=hotspotpro-pool]] = 0) do={ /ip pool add name=hotspotpro-pool ranges=${plan.poolFrom}-${plan.poolTo} comment="HotspotPro: guest pool"; :put "Address pool created" } else={ /ip pool set [find where name=hotspotpro-pool] ranges=${plan.poolFrom}-${plan.poolTo} comment="HotspotPro: guest pool"; :put "Address pool kept" } } on-error={ :set hpFails ($hpFails + 1); :put "HotspotPro: address pool step skipped" }`);
    say("Creating the DHCP server...");
    // Phones must use this router for DNS. A public DNS address lets them reach the internet check and the login page never opens.
    add(`:do { :if ([:len [/ip dhcp-server network find where comment="HotspotPro"]] = 0) do={ /ip dhcp-server network add address=${plan.network} gateway=${plan.gateway} dns-server=${plan.gateway} comment="HotspotPro"; :put "DHCP network created" } else={ /ip dhcp-server network set [find where comment="HotspotPro"] address=${plan.network} gateway=${plan.gateway} dns-server=${plan.gateway}; :put "DHCP network kept" } } on-error={ :set hpFails ($hpFails + 1); :put "HotspotPro: DHCP network step skipped" }`);
    add(`:do { :if ([:len [/ip dhcp-server find where name=hotspotpro-dhcp]] = 0) do={ /ip dhcp-server add name=hotspotpro-dhcp interface=hotspotpro-bridge address-pool=hotspotpro-pool disabled=no comment="HotspotPro: guest DHCP"; :put "DHCP server created" } else={ /ip dhcp-server set [find where name=hotspotpro-dhcp] interface=hotspotpro-bridge address-pool=hotspotpro-pool disabled=no comment="HotspotPro: guest DHCP"; :put "DHCP server kept" } } on-error={ :set hpFails ($hpFails + 1); :put "HotspotPro: DHCP server step skipped" }`);
    say("Adding the internet sharing rule...");
    add(`:do { :if ([:len [/ip firewall nat find where comment="HotspotPro NAT"]] = 0) do={ /ip firewall nat add chain=srcnat out-interface=${wan} action=masquerade comment="HotspotPro NAT"; :put "Internet sharing rule added" } else={ /ip firewall nat set [find where comment="HotspotPro NAT"] out-interface=${wan} action=masquerade; :put "Internet sharing rule kept" } } on-error={ :set hpFails ($hpFails + 1); :put "HotspotPro: NAT step skipped" }`);
    // One mode at a time. Cloud asks RADIUS. Local does not, and the check-in copies vouchers onto the router instead.
    const useCloud = router.loginMode === "cloud" && !!radius && process.env.HOTSPOTPRO_RADIUS === "on";
    stage("Creating the hotspot server");
    say("Creating the hotspot server...");
    const loginName = loginDnsFromName(router.name, router.dnsName);
    // A hotspot that is not running yet (first setup) stays off until OUR login page is on the router, so
    // nobody meets MikroTik's own page in between. One that is running is never switched off.
    add(`:global hpGate 0; :do { :if ([:len [/ip hotspot find where name=hotspotpro && disabled=no]] = 0) do={ :set hpGate 1 } } on-error={ }`);
    // Upsert profile + server. Never remove a live hotspot — that signs everyone out.
    add(
      hotspotProfileEnsureLine({
        always: [
          `hotspot-address=${plan.gateway}`,
          "trial-uptime-limit=0s",
          ...(useCloud ? ["use-radius=yes", "radius-accounting=yes", "radius-interim-update=1m"] : ["use-radius=no"]),
        ],
        onFail: ":set hpFails ($hpFails + 1); :put \"HotspotPro: could not create the hotspot profile\"",
      }),
    );
    // Login By (all four) + DNS Name — separate from use-radius so WinBox never stays blank.
    safe(`/ip hotspot profile set [find where name=hotspotpro] login-by=${HOTSPOT_LOGIN_BY}`, false, "Login By: Cookie, HTTP CHAP, HTTP PAP, MAC Cookie (MAC off — required for vouchers)");
    for (const line of dnsNameApplyLines(router.name, router.dnsName)) add(line);
    say(`DNS Name set to ${loginName} (Server Profiles)`);
    add(
      hotspotServerEnsureLine({ onFail: ":set hpFails ($hpFails + 1)" }),
    );
    add(
      `:do { :if ([:len [/ip hotspot find where name=hotspotpro]] = 0) do={ :set hpFails ($hpFails + 1); :put "HotspotPro: CRITICAL — IP → Hotspot → Servers is still empty" } else={ :put "HotspotPro: hotspot server is ready (Servers shows hotspotpro)" } } on-error={ }`,
    );
    // One phone per MAC. Shared users stay at 1 unless a package on the site says more.
    safe(`/ip hotspot set [find where name=hotspotpro] addresses-per-mac=1`, true);
    add(`:do { :if ($hpGate = 1) do={ /ip hotspot disable [find where name=hotspotpro]; :put "The hotspot starts as soon as your login page is on the router." } } on-error={ }`);
    // Bypass bindings let phones skip the voucher page — clear them on every setup / reprovision.
    // Keep the Free WiFi binding — reprovision must not cut off people using Free WiFi.
    if (!input.existing) safe(`/ip hotspot ip-binding remove [find where type=bypassed && comment!="HotspotPro free wifi" && comment!="HotspotPro AP" && ${NOT_OURS}]`, true, "Removed hotspot bypass bindings");
    else say("Existing router: its own users, profiles, bindings and hotspot servers are kept.");
    // Never kick people already online: no active/cookie wipe on reprovision.
    say("Keeping customers who are already online...");
    // Static DNS for the login name is already created in dnsNameApplyLines; keep a setup-time copy with the known gateway.
    safe(`/ip dns static remove [find where comment="HotspotPro login"]`, true);
    for (const n of loginNames(router.name, router.dnsName)) safe(`/ip dns static add name=${q(n)} address=${plan.gateway} comment="HotspotPro login"`, true, n === loginName ? "Login name points at this router" : undefined);
    safe(`/ip firewall nat remove [find where comment="HotspotPro DNS"]`, true);
    safe(`/ip firewall nat add chain=dstnat in-interface=hotspotpro-bridge protocol=udp dst-port=53 action=redirect to-ports=53 comment="HotspotPro DNS"`, false, "Customer DNS stays on this router");
    safe(`/ip firewall nat add chain=dstnat in-interface=hotspotpro-bridge protocol=tcp dst-port=53 action=redirect to-ports=53 comment="HotspotPro DNS"`, true);
    say("Creating hotspot user profiles...");
    // When time/data ends: clear cookie + drop WiFi so tapping the saved network opens the portal again.
    for (const line of hotspotReauthEnsureLines()) add(line);
    if (!input.existing) safe(`/ip hotspot user profile set [find where name=default] shared-users=1 session-timeout=0s idle-timeout=${HOTSPOT_IDLE} keepalive-timeout=${HOTSPOT_KEEPALIVE} mac-cookie-timeout=${deviceRememberRos()}`, false, "Default profile allows one device");
    add(logoutApplyLine());
    // Site packages → WinBox User Profiles (vouchers use these by package name).
    for (const line of packageProfileLines(router.ip || "")) add(line);
    say("Package profiles are ready under IP → Hotspot → User Profiles.");
    if (radius) {
      say("Configuring RADIUS login...");
      // RouterOS asks this server whether each voucher may get online (time, data and speed limits come back in the answer).
      const target = radiusTarget(radius.host);
      const secret = q(radius.secret);
      const ports = `authentication-port=${radius.authPort} accounting-port=${radius.acctPort}`;
      if (target.ip) {
        safe(`/radius add service=hotspot address=${target.ip} secret=${secret} ${ports} timeout=5s comment="HotspotPro"`, false, "RADIUS server added");
      } else if (target.name) {
        add(`:local hpRad ""`);
        add(`:do { :set hpRad [/resolve ${q(target.name)}] } on-error={ :set hpFails ($hpFails + 1); :log warning "HotspotPro step failed: could not resolve the RADIUS server"; :put "HotspotPro could not find the RADIUS server name. Setup continues." }`);
        safe(`/radius add service=hotspot address=$hpRad secret=${secret} ${ports} timeout=5s comment="HotspotPro"`, false, "RADIUS server added");
      }
      safe(`/radius set [find where comment="HotspotPro"] require-message-auth=no`, true, "RADIUS message-auth compatible");
    } else if (router.loginMode === "cloud") {
      say("Vouchers stay in HotspotPro and are sent to this router.");
    } else {
      say("Vouchers are stored on this router.");
    }
    // Login pages go on the router either way. Cloud and local both send the phone to the same portal.
    // Do NOT run /ip hotspot reset-html — it asks "Current html pages will be lost? [y/N]" in the
    // terminal and stops a pasted setup. We clear old pages and download HotspotPro's captive portal instead.
    const tls = origin.startsWith("https:") ? " check-certificate=no" : "";
    stage("Installing the HotspotPro captive portal");
    say("Installing the HotspotPro captive portal...");
    // Do not set html-directory yet — pointing at flash/hotspot before HotspotPro pages land serves MikroTik's factory portal.
    // Download OVER the existing pages — no delete first. Deleting left the folder empty while the
    // downloads ran, and MikroTik served its default portal to anyone connecting during a reprovision.
    // If a page did not take (no HotspotPro marker), the retry loops below delete and fetch again.
    say("Downloading the captive portal pages...");
    const pull = (page: string, dest: string, quiet: boolean, done?: string) => {
      safe(`/tool fetch url="${origin}/api/provision/${token}/${page}" dst-path=${dest}${tls}`, quiet, done);
    };
    for (const page of ["login.html", "rlogin.html", "alogin.html", "error.html", "logout.html", "redirect.html", "status.html", "md5.js"]) {
      pull(page, `($hpDir . "/${page}")`, false, `Downloaded ${page}`);
      pull(page, `("hotspot/${page}")`, true);
      pull(page, `("flash/hotspot/${page}")`, true);
    }
    pull("hotspotpro.css", `($hpDir . "/hotspotpro.css")`, true, "Downloaded the skin stylesheet");
    pull("hotspotpro.css", `("hotspot/hotspotpro.css")`, true);
    pull("hotspotpro.css", `("flash/hotspot/hotspotpro.css")`, true);
    const loginUrl = `${origin}/api/provision/${token}/login.html`;
    const rloginUrl = `${origin}/api/provision/${token}/rlogin.html`;
    // Require the HotspotPro marker — MikroTik's factory login.html also has link-login-only.
    add(`:do { :local hpTry 0; :local hpBody ""; :while ($hpTry < 4) do={ :do { :set hpBody [/file get [find where name=($hpDir . "/login.html")] contents] } on-error={ }; :if ([:typeof [:find $hpBody "${PORTAL_MARKER}"]] = "num") do={ :set hpTry 4; :put "Your HotspotPro login page is on the router." } else={ :do { /file remove [find where name=($hpDir . "/login.html")] } on-error={ }; :do { /file remove [find where name="hotspot/login.html"] } on-error={ }; :do { /file remove [find where name="flash/hotspot/login.html"] } on-error={ }; :do { /tool fetch url="${loginUrl}" dst-path=($hpDir . "/login.html")${tls} } on-error={ }; :do { /tool fetch url="${loginUrl}" dst-path="hotspot/login.html"${tls} } on-error={ }; :do { /tool fetch url="${loginUrl}" dst-path="flash/hotspot/login.html"${tls} } on-error={ }; :set hpTry ($hpTry + 1); :delay 4s; :put "HotspotPro is downloading your login page again..." } } } on-error={ }`);
    add(`:do { :local hpTry 0; :local hpBody ""; :while ($hpTry < 4) do={ :do { :set hpBody [/file get [find where name=($hpDir . "/rlogin.html")] contents] } on-error={ }; :if ([:typeof [:find $hpBody "${PORTAL_MARKER}"]] = "num") do={ :set hpTry 4; :put "Downloaded HotspotPro rlogin.html" } else={ :do { /file remove [find where name=($hpDir . "/rlogin.html")] } on-error={ }; :do { /file remove [find where name="hotspot/rlogin.html"] } on-error={ }; :do { /file remove [find where name="flash/hotspot/rlogin.html"] } on-error={ }; :do { /tool fetch url="${rloginUrl}" dst-path=($hpDir . "/rlogin.html")${tls} } on-error={ }; :do { /tool fetch url="${rloginUrl}" dst-path="hotspot/rlogin.html"${tls} } on-error={ }; :do { /tool fetch url="${rloginUrl}" dst-path="flash/hotspot/rlogin.html"${tls} } on-error={ }; :set hpTry ($hpTry + 1); :delay 4s; :put "HotspotPro is downloading your login page again..." } } } on-error={ }`);
    // Point the profile again after pages land, and turn off any other hotspot that would serve MikroTik defaults.
    // Prefer flash only when that login.html is HotspotPro's — existence alone can be MikroTik factory HTML.
    add(`:do { :local hpPick "hotspot"; :local hpFlash ""; :do { :set hpFlash [/file get [find where name="flash/hotspot/login.html"] contents] } on-error={ }; :if ([:typeof [:find $hpFlash "${PORTAL_MARKER}"]] = "num") do={ :set hpPick "flash/hotspot" }; /ip hotspot profile set [find where name=hotspotpro] html-directory=$hpPick; :global hpHtmlDir; :set hpHtmlDir $hpPick } on-error={ }`);
    // html-directory-override is missing on older RouterOS — its own run-time-parsed command.
    add(optionalRos(`/ip hotspot profile set [find where name=hotspotpro] html-directory-override=$hpHtmlDir`, ["hpHtmlDir"]));
    if (!input.existing) add(`:do { /ip hotspot disable [find where name!="hotspotpro"] } on-error={ }`);
    else {
      add(`:do { ${applyHtmlDirectoryRos(true)} } on-error={ }`);
      add(`:do { :if ([:len [/ip hotspot find where name!="hotspotpro" && disabled=no]] = 0) do={ :put "This router had no hotspot of its own. Add the customer ports or Wi-Fi to hotspotpro-bridge, or set it up as a New router, so customers see your login page." } else={ :put "The hotspots already on this router now open the HotspotPro login page." } } on-error={ }`);
    }
    add(`:do { /ip hotspot set [find where name=hotspotpro] disabled=no } on-error={ }`);
    add(`:do { /ip hotspot enable [find where name=hotspotpro] } on-error={ }`);
    // System captive sheet must open OUR voucher login — not MikroTik factory HTML.
    say("Locking the system captive portal to HotspotPro voucher login...");
    add(`:do { /interface detect-internet set detect-interface-list=none } on-error={ }`);
    for (const host of [
      "captive.apple.com",
      "www.apple.com",
      "connectivitycheck.gstatic.com",
      "clients3.google.com",
      "www.gstatic.com",
      "generate_204",
      "android.com",
      "msftconnecttest.com",
      "msftncsi.com",
      "detectportal.firefox.com",
      "networkcheck.kde.org",
      "neverssl.com",
    ]) {
      add(`:do { /ip hotspot walled-garden remove [find where dst-host~"${host}"] } on-error={ }`);
    }
    say("The HotspotPro captive portal is in the hotspot folder. Open Files in WinBox to see it.");
    if (input.apiPassword && /^[A-Za-z0-9]{12,32}$/.test(input.apiPassword)) {
      const secret = q(input.apiPassword);
      say("Creating the management login...");
      add(`:do { :if ([:len [/user find where name=hotspotpro]] = 0) do={ /user add name=hotspotpro group=full password=${secret} comment="HotspotPro" } else={ /user set [find where name=hotspotpro] password=${secret} }; /ip service set api port=8728 available-from=192.168.88.0/24 disabled=no; :put "API user created: hotspotpro" } on-error={ :put "HotspotPro: the management login step had a problem and was skipped. Setup continues." }`);
    }
    // Disconnect / Reconnect support for the whole router (see internetSwitchCommands).
    for (const command of internetSwitchCommands(origin, token)) safe(command, command.includes(" remove "));
    // Before a customer has logged in, the router blocks everything except the portal. An IP rule covers
    // HTTPS (the name-only walled garden is HTTP). The name rule covers the case where the address changes.
    const seenGarden = new Set<string>();
    const garden = (name: string) => {
      if (!name || LOOPBACK.test(name) || seenGarden.has(name)) return;
      seenGarden.add(name);
      for (const ip of ipv4sOf(name)) {
        if (LOOPBACK.test(ip) || seenGarden.has(`ip:${ip}`)) continue;
        seenGarden.add(`ip:${ip}`);
        add(walledGardenIpLine(ip));
      }
      if (!IPV4.test(name)) {
        add(walledGardenHostLine(name));
        for (const line of walledGardenHttpsLines(name)) add(line);
      }
    };
    say("Allowing the login page before a customer has paid...");
    garden(host);
    try { garden(new URL(portalBase).hostname); } catch { /* portal address was not a URL */ }
    stage("Configuring firewall and login access");
    say("Configuring firewall rules...");
    say("Configuring tethering protection...");
    // Block / log only / off, from the main hotspot settings.
    for (const line of tetheringLines()) add(line);
    say(tetheringMode() === "off" ? "Tethering protection is off." : tetheringMode() === "log" ? "Tethering is logged, not blocked." : "Tethering protection enabled.");
    say("Login page access is set.");
    say("The check-in is scheduled.");
    say("Final check, turning the services on...");
    safe(`/ip dhcp-server enable [find where name=hotspotpro-dhcp]`, true, "DHCP server enabled");
    safe(`/ip hotspot enable [find where name=hotspotpro]`, true, "Hotspot server enabled");
  }

  if (router.pppoeEnabled) {
    const pppoe = planNetwork(router.pppoeNetwork || "192.168.91.0/24", undefined);
    add(`# --- PPPoE network ${pppoe.network}`);
    stage("Configuring PPPoE");
    say("Configuring PPPoE...");
    safe(`/ip pool remove [find where name=hotspotpro-pppoe-pool]`, true);
    safe(`/ppp profile remove [find where name=hotspotpro-pppoe]`, true);
    safe(`/interface pppoe-server server remove [find where service-name=hotspotpro]`, true);
    safe(`/ip pool add name=hotspotpro-pppoe-pool ranges=${pppoe.poolFrom}-${pppoe.poolTo}`, false, "PPPoE address pool created");
    safe(`/ppp profile add name=hotspotpro-pppoe local-address=${pppoe.gateway} remote-address=hotspotpro-pppoe-pool dns-server=${pppoe.gateway} change-tcp-mss=yes only-one=yes`, false, "PPPoE profile created");
    safe(`/ppp aaa set use-radius=${router.loginMode === "cloud" && !!radius ? "yes" : "no"}`, true);
    safe(`/interface pppoe-server server add service-name=hotspotpro interface=hotspotpro-bridge default-profile=hotspotpro-pppoe authentication=pap,chap,mschap2 one-session-per-host=yes disabled=no`, false, "PPPoE server started");
  }

  // Always attach WiFi to the hotspot bridge when wireless is on — including Existing Router
  // reprovision — otherwise joining the SSID never shows the voucher portal.
  // Use :execute for wifi sets so RouterOS never pauses for keyboard (y/N) mid-setup.
  if (input.wireless && input.existing) {
    say("Existing router: Wi-Fi names and bridges are left as they are.");
  } else if (input.wireless) {
    const wifiName = (ssid && ssid.trim()) || loginDnsFromName(router.name) || "HotspotPro";
    add(`# --- WiFi`);
    stage("Configuring wireless for the captive portal");
    say("Configuring wireless interfaces for the captive portal...");
    const band = wifiName.replace(/\s+5G$/i, "").slice(0, 29);
    const ssid24 = q(band.slice(0, 32));
    const ssid5 = q(`${band} 5G`.slice(0, 32));
    add(`:do { :local hpWifi 0; :do { :set hpWifi [:len [/interface wifi find]] } on-error={ }; :if ($hpWifi > 0) do={ :put "Found RouterOS 7 wifi interfaces, configuring..."; :do { /interface wifi configuration set [find] ssid=${ssid24} mode=ap } on-error={ }; :do { /interface wifi set [find where name=wifi1] disabled=no configuration.ssid=${ssid24} configuration.mode=ap ${wifiSecurity(router.wifiPassword || "")} datapath.bridge=hotspotpro-bridge } on-error={ }; :do { /interface wifi set [find where name=wifi2] disabled=no configuration.ssid=${ssid5} configuration.mode=ap ${wifiSecurity(router.wifiPassword || "")} datapath.bridge=hotspotpro-bridge } on-error={ }; :do { :foreach p in=[/interface wifi find] do={ :local n [/interface wifi get $p name]; :if ($n != "wifi1" && $n != "wifi2") do={ /interface wifi set $p disabled=no configuration.ssid=${ssid24} configuration.mode=ap ${wifiSecurity(router.wifiPassword || "")} datapath.bridge=hotspotpro-bridge } } } on-error={ }; :put "RouterOS 7 wifi interfaces configured." } } on-error={ }`);
    add(`:do { :foreach p in=[/interface wifiwave2 find] do={ :do { /interface wifiwave2 set $p disabled=no configuration.ssid=${ssid24} configuration.mode=ap ${wifiSecurity(router.wifiPassword || "")} datapath.bridge=hotspotpro-bridge } on-error={ } } } on-error={ }`);
    add(`:do { :do { ${legacyWifiSecurity(router.wifiPassword || "")} } on-error={ }; :do { /interface wireless set [find where name=wlan1] disabled=no ssid=${ssid24} mode=ap-bridge security-profile=default } on-error={ }; :do { /interface wireless set [find where name=wlan2] disabled=no ssid=${ssid5} mode=ap-bridge security-profile=default } on-error={ } } on-error={ }`);
    // ROS7 wifi: datapath.bridge only. Also remove factory bridge ports so WiFi is not free internet.
    add(`:do { :foreach p in=[/interface wifi find] do={ :local n [/interface wifi get $p name]; :if ($n != $hpKeep) do={ :do { /interface bridge port remove [find where interface=$n] } on-error={ } } } } on-error={ }`);
    add(`:do { :foreach p in=[/interface wifiwave2 find] do={ :local n [/interface wifiwave2 get $p name]; :if ($n != $hpKeep) do={ :do { /interface bridge port remove [find where interface=$n] } on-error={ } } } } on-error={ }`);
    add(`:do { :foreach p in=[/interface wireless find] do={ :local n [/interface wireless get $p name]; :if ($n != $hpKeep) do={ :do { /interface bridge port remove [find where interface=$n] } on-error={ }; :do { /interface bridge port add bridge=hotspotpro-bridge interface=$n comment="HotspotPro" } on-error={ } } } } on-error={ }`);
    // One command per menu — a router only has one of these, and a missing menu must not skip the others.
    add(optionalRos(`/interface wifi enable [find]`));
    add(optionalRos(`/interface wifiwave2 enable [find]`));
    add(optionalRos(`/interface wireless enable [find]`));
    for (const name of ["wifi1", "wifi2", "wlan1", "wlan2"]) keepPort(name);
    say(cleanWifiPassword(router.wifiPassword || "") ? "WiFi is set with its password. Customers then log in on the portal page." : "WiFi is set. Customers log in on the portal page.");
  } else if (!input.wireless) {
    say("Wireless setup skipped. This router is using its LAN ports.");
  }

  if (router.hotspotEnabled !== false && !input.existing) {
    // Close factory NAT / DHCP / IPv6 leaks that otherwise give free internet past the hotspot.
    say("Closing free-internet paths past the captive portal...");
    safe(`/ip hotspot set [find where name=hotspotpro] interface=hotspotpro-bridge disabled=no addresses-per-mac=1`, true);
    // Only disable defconf/empty-comment masquerade — keep HotspotPro* NAT (including Multi-WAN).
    safe(`/ip firewall nat disable [find where chain=srcnat action=masquerade comment=""]`, true);
    safe(`/ip firewall nat disable [find where chain=srcnat action=masquerade comment~"defconf"]`, true, "Factory NAT disabled so only hotspot shares internet");
    safe(`/ip firewall nat enable [find where comment~"HotspotPro"]`, true);
    safe(`/ip dhcp-server disable [find where name!="hotspotpro-dhcp" && name!="hotspotpro-admin-dhcp" && name!="hotspotpro-open-dhcp"]`, true, "Factory DHCP disabled");
    safe(`/ip dhcp-server enable [find where name="hotspotpro-dhcp"]`, true);
    add(`:do { :execute script={/ipv6 settings set disable-ipv6=yes}; :put "IPv6 disabled so phones cannot bypass the voucher page" } on-error={ :do { /ipv6 settings set disable-ipv6=yes } on-error={ } }`);
    add(`:do { :if ([:len [/ipv6 firewall filter find where comment="HotspotPro no IPv6"]] = 0) do={ /ipv6 firewall filter add chain=forward action=drop in-interface=hotspotpro-bridge comment="HotspotPro no IPv6" } } on-error={ }`);
  }

  add(`# --- Self-check: is the ISP port working?`);
  stage("Checking the internet connection");
  say("Checking the internet...");
  add(`:do { :local n 0; :while ($n < 10 && [/ip dhcp-client get [find where interface=${wan}] status] != "bound") do={ :delay 2s; :set n ($n + 1) }; :if ([/ip dhcp-client get [find where interface=${wan}] status] != "bound") do={ :set hpWan "down"; :put "The internet cable on ${wan} has no address from your ISP yet. Check the cable and modem."; :log warning "HotspotPro: the ISP port ${wan} has no address from your ISP yet. Check the cable and modem on ${wan}." } else={ :put "Internet port ${wan} has an address." } } on-error={ }`);
  add(`:do { :if ($hpWan = "") do={ :if ([/ping 8.8.8.8 count=3] = 0) do={ :set hpNet "down"; :put "The router cannot reach the internet yet. Customers will not get online until it works."; :log warning "HotspotPro: the router cannot reach the internet (ping 8.8.8.8 failed). Customers will not get online until it works." } else={ :put "The router can reach the internet." } } } on-error={ }`);
  add(`# --- Tell HotspotPro this router finished setting up`);
  stage("Reporting back to HotspotPro");
  say("Telling HotspotPro this router is ready...");
  const reportTls = origin.startsWith("https:") ? " check-certificate=no" : "";
  add(`:do { :local hpSerial ""; :local hpSwid ""; :do { :set hpSerial [/system routerboard get serial-number] } on-error={ }; :do { :set hpSwid [/system license get software-id] } on-error={ }; :local hpBoard ""; :do { :set hpBoard [/system resource get board-name]; :while ([:typeof [:find $hpBoard " "]] = "num") do={ :local p [:find $hpBoard " "]; :set hpBoard ([:pick $hpBoard 0 $p] . "+" . [:pick $hpBoard ($p + 1) [:len $hpBoard]]) } } on-error={ }; :local hpTry 0; :while ($hpTry < 4) do={ :do { /tool fetch url=(${q(`${origin}/api/provision/${token}/done?failed=`)} . $hpFails . "&dm=" . $hpDm . "&wan=" . $hpWan . "&net=" . $hpNet . "&serial=" . $hpSerial . "&swid=" . $hpSwid . "&board=" . $hpBoard) keep-result=no${reportTls}; :set hpTry 4; :put "HotspotPro received this router." } on-error={ :set hpTry ($hpTry + 1); :delay 8s; :put "HotspotPro is reaching the site again..." } } } on-error={ :put "HotspotPro could not be told that setup finished. The router is still configured."; :log warning "HotspotPro could not report back to the server" }`);
  if (router.hotspotEnabled !== false) safe(`/system script run hotspotpro-control`, true);
  add(`:log info ("HotspotPro provisioning finished, steps failed: " . $hpFails)`);
  say("==========================================");
  say("HotspotPro setup is complete.");
  say("==========================================");
  say("Your hotspot is configured and ready.");
  say("Customers who connect are sent to your login page.");
  if (hotspotNetwork) say(`Hotspot network: ${hotspotNetwork}`);
  if (hotspotGateway) say(`Gateway: ${hotspotGateway}`);
  say("Thank you for using our system.");
  say("Continue to create a package and a voucher to enjoy this service.");
  say("==========================================");
  add(`:if ($hpFails > 0) do={ :put ("HotspotPro finished with " . $hpFails . " step(s) skipped. Look in the router log for HotspotPro step failed.") }`);
  add(`:global hpSetup "${SETUP_VERSION}"`);
  // Globals are wiped on reboot. Keep the version in a tiny script too, so a power cut does not
  // make the next check-in re-run the whole setup (which re-downloads the portal pages).
  for (const line of setupVersionMarkLines()) add(line);
  return guardOptionalMenus(lines.join("\n")) + "\n";
}
