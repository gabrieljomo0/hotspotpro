// Router settings (Advanced → Router settings): the form values for one router, their defaults, the checks
// on what was typed, and the RouterOS script each section sends. Every line is wrapped so one failing line
// never stops the rest, and nothing here touches the router's check-in to HotspotPro.

import { parseLanIp } from "@/components/dashboard/routers/hotspotSizing";
import type { RouterInfo } from "@/components/dashboard/data/dashboard-data";

export const HOTSPOT_BRIDGE = "hotspotpro-bridge";
export const HOTSPOT_POOL = "hotspotpro-pool";
export const LAN_BRIDGE = "hotspotpro-admin";
export const LAN_POOL = "hotspotpro-admin-pool";

export type ServiceKey = "api" | "api-ssl" | "ssh" | "telnet" | "ftp" | "winbox" | "www" | "www-ssl";
export type ServiceSetting = { enabled: boolean; port: string; allowed: string };

export type RouterSettings = {
  // Basic network
  wanPort: string;
  wanMode: "dhcp" | "static";
  wanStaticAddress: string;
  wanStaticGateway: string;
  usePeerDns: boolean;
  usePeerNtp: boolean;
  hotspotIp: string;
  hotspotPorts: string[];
  hotspotDhcp: boolean;
  hotspotDns: string;
  lanIp: string;
  lanPorts: string[];
  lanDhcp: boolean;
  lanDns: string;
  // Security & access
  services: Record<ServiceKey, ServiceSetting>;
  managementIps: string;
  blockUnwanted: boolean;
  adminUsername: string;
  adminPassword: string;
  // DNS & time
  dnsServers: string;
  allowRemoteRequests: boolean;
  cacheSize: string;
  cacheMaxTtl: string;
  queryServerTimeout: string;
  queryTotalTimeout: string;
  maxUdpPacketSize: string;
  maxConcurrentQueries: string;
  maxConcurrentTcp: string;
  ntpEnabled: boolean;
  ntpPrimary: string;
  ntpSecondary: string;
  timezoneAuto: boolean;
  timezone: string;
};

export const SERVICE_LABELS: Record<ServiceKey, string> = {
  api: "API service",
  "api-ssl": "API-SSL service",
  ssh: "SSH",
  telnet: "Telnet",
  ftp: "FTP",
  winbox: "WinBox",
  www: "HTTP (WebFig)",
  "www-ssl": "HTTPS (WebFig)",
};

export const SERVICE_HELP: Record<ServiceKey, string> = {
  api: "HotspotPro manages the router through this. It always stays on.",
  "api-ssl": "The API over an encrypted connection.",
  ssh: "Command line over the network.",
  telnet: "Old, unencrypted command line. Best left off.",
  ftp: "File transfer. Best left off unless you upload files by FTP.",
  winbox: "The WinBox app. Remote WinBox from HotspotPro needs this on.",
  www: "The router's web page (WebFig).",
  "www-ssl": "WebFig over HTTPS. Needs a certificate on the router.",
};

const WIRELESS = /^(wifi|wlan)/i;
const byName = (a: string, b: string) =>
  a.startsWith("sfp") === b.startsWith("sfp") ? a.localeCompare(b, undefined, { numeric: true }) : a.startsWith("sfp") ? -1 : 1;

/**
 * The router's wired ports (ethernet and SFP). Once the router has checked in it reports its real ports,
 * so a 10-port router shows 10 and a 3-port one shows 3; until then the usual five plus SFP are shown.
 */
export function portChoices(router: RouterInfo): string[] {
  const reported = (router.ports ?? []).filter((p) => !WIRELESS.test(p));
  if (reported.length) return [...new Set(reported)].sort(byName);
  const known = [router.wanInterface, router.managementPort, ...(router.ispLinks ?? []).map((l) => l.interface)]
    .filter((p): p is string => !!p && /^(ether|sfp)[A-Za-z0-9-]*$/.test(p));
  return [...new Set(["sfp1", "ether1", "ether2", "ether3", "ether4", "ether5", ...known])].sort(byName);
}

/** The router's Wi-Fi radios as it reported them (wifi1, wifi2…), or the usual two until it has. */
export function wirelessChoices(router: RouterInfo): string[] {
  const reported = (router.ports ?? []).filter((p) => WIRELESS.test(p));
  if (reported.length) return [...new Set(reported)].sort(byName);
  return router.hasWireless === false ? [] : ["wifi1", "wifi2"];
}

export function defaultSettings(router: RouterInfo): RouterSettings {
  const wan = router.wanInterface || "ether1";
  const ports = portChoices(router).filter((p) => p !== wan);
  const last = ports.filter((p) => p.startsWith("ether")).pop();
  const lanPorts = router.lastPortFree !== false && last ? [last] : [];
  const gateway = router.hotspotGatewayIp && router.hotspotNetwork
    ? `${router.hotspotGatewayIp}/${router.hotspotNetwork.split("/")[1] ?? "24"}`
    : "192.168.50.1/24";
  return {
    wanPort: wan,
    wanMode: "dhcp",
    wanStaticAddress: "",
    wanStaticGateway: "",
    usePeerDns: false,
    usePeerNtp: false,
    hotspotIp: gateway,
    hotspotPorts: ports.filter((p) => !lanPorts.includes(p)),
    hotspotDhcp: true,
    hotspotDns: "",
    lanIp: "192.168.88.1/24",
    lanPorts,
    lanDhcp: true,
    lanDns: "",
    services: {
      api: { enabled: true, port: "8728", allowed: "" },
      "api-ssl": { enabled: false, port: "8729", allowed: "" },
      ssh: { enabled: true, port: "22", allowed: "" },
      telnet: { enabled: false, port: "23", allowed: "" },
      ftp: { enabled: false, port: "21", allowed: "" },
      winbox: { enabled: true, port: "8291", allowed: "" },
      www: { enabled: true, port: "80", allowed: "" },
      "www-ssl": { enabled: false, port: "443", allowed: "" },
    },
    managementIps: "",
    blockUnwanted: false,
    adminUsername: "admin",
    adminPassword: "",
    dnsServers: "8.8.8.8,1.1.1.1",
    allowRemoteRequests: true,
    cacheSize: "2048",
    cacheMaxTtl: "1w",
    queryServerTimeout: "2s",
    queryTotalTimeout: "10s",
    maxUdpPacketSize: "4096",
    maxConcurrentQueries: "100",
    maxConcurrentTcp: "20",
    ntpEnabled: true,
    ntpPrimary: "0.pool.ntp.org",
    ntpSecondary: "1.pool.ntp.org",
    timezoneAuto: false,
    timezone: "Africa/Accra",
  };
}

// ---------- checks ----------

const IP = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/;
const CIDR = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}(\/([0-9]|[12]\d|3[0-2]))?$/;
const HOST = /^[A-Za-z0-9]([A-Za-z0-9.-]{0,251}[A-Za-z0-9])?$/;
const PORT_NAME = /^[A-Za-z][A-Za-z0-9._-]{0,30}$/;
const DURATION = /^\d{1,6}(ms|s|m|h|d|w)?$/;
const NUMBER = /^\d{1,6}$/;
const USER = /^[A-Za-z0-9._-]{1,32}$/;
const TZ = /^[A-Za-z]+(\/[A-Za-z0-9_+-]+){0,2}$/;

const list = (text: string) => text.split(",").map((s) => s.trim()).filter(Boolean);
const ipList = (text: string) => list(text).every((ip) => IP.test(ip));
const cidrList = (text: string) => list(text).every((ip) => CIDR.test(ip));

export function wanAddressRange(value: string): string | null {
  const parsed = parseLanIp(value);
  return "error" in parsed ? null : parsed.network;
}

export type Section = "basic" | "security" | "dns";

/** Plain-words problems with what was typed, keyed by field. Empty when it can be sent. */
export function problems(s: RouterSettings, section: Section): Record<string, string> {
  const out: Record<string, string> = {};
  if (section === "basic") {
    if (!PORT_NAME.test(s.wanPort)) out.wanPort = "Pick the port the internet cable goes into.";
    if (s.wanMode === "static") {
      if (!CIDR.test(s.wanStaticAddress) || !s.wanStaticAddress.includes("/")) out.wanStaticAddress = "Use the form 41.66.10.20/30 (address, slash, size).";
      if (!IP.test(s.wanStaticGateway)) out.wanStaticGateway = "Type the gateway your internet provider gave you, like 41.66.10.21.";
    }
    const hs = parseLanIp(s.hotspotIp);
    if ("error" in hs) out.hotspotIp = hs.error;
    const lan = parseLanIp(s.lanIp);
    if ("error" in lan) out.lanIp = lan.error;
    if (!("error" in hs) && !("error" in lan) && hs.network === lan.network) out.lanIp = "The LAN must use a different range from the hotspot.";
    if (s.hotspotPorts.length === 0) out.hotspotPorts = "Pick at least one port for the captive portal.";
    if (s.hotspotPorts.includes(s.wanPort) || s.lanPorts.includes(s.wanPort)) out.hotspotPorts = "The internet (WAN) port cannot be a hotspot or LAN port.";
    if (s.hotspotDns && !ipList(s.hotspotDns)) out.hotspotDns = "Addresses separated by commas, like 8.8.8.8,1.1.1.1.";
    if (s.lanDns && !ipList(s.lanDns)) out.lanDns = "Addresses separated by commas, like 192.168.88.1,8.8.8.8.";
  }
  if (section === "security") {
    for (const [key, svc] of Object.entries(s.services) as [ServiceKey, ServiceSetting][]) {
      const port = Number(svc.port);
      if (!NUMBER.test(svc.port) || port < 1 || port > 65535) out[`svc-${key}`] = "A port is a number from 1 to 65535.";
      if (svc.allowed && !cidrList(svc.allowed)) out[`svc-${key}`] = "Use addresses or ranges like 192.168.1.0/24, separated by commas.";
    }
    if (s.managementIps && !cidrList(s.managementIps)) out.managementIps = "Use addresses or ranges like 192.168.1.0/24, separated by commas.";
    if (!USER.test(s.adminUsername)) out.adminUsername = "Letters, numbers, dot, dash or underscore only.";
    if (s.adminUsername === "hotspotpro") out.adminUsername = "That login is used by HotspotPro. Use your own admin name.";
    if (s.adminPassword && (s.adminPassword.length < 6 || /["$\\'`;{}\s]/.test(s.adminPassword))) {
      out.adminPassword = "At least 6 characters, with no spaces, quotes, $, ;, braces or backslashes.";
    }
  }
  if (section === "dns") {
    if (!s.dnsServers || !ipList(s.dnsServers)) out.dnsServers = "Addresses separated by commas, like 8.8.8.8,1.1.1.1.";
    for (const key of ["cacheSize", "maxUdpPacketSize", "maxConcurrentQueries", "maxConcurrentTcp"] as const) {
      if (!NUMBER.test(s[key])) out[key] = "A whole number.";
    }
    for (const key of ["cacheMaxTtl", "queryServerTimeout", "queryTotalTimeout"] as const) {
      if (!DURATION.test(s[key])) out[key] = "A time like 2s, 10s, 1h or 1w.";
    }
    if (s.ntpEnabled) {
      if (!HOST.test(s.ntpPrimary)) out.ntpPrimary = "A server name or address, like 0.pool.ntp.org.";
      if (s.ntpSecondary && !HOST.test(s.ntpSecondary)) out.ntpSecondary = "A server name or address, like 1.pool.ntp.org.";
    }
    if (!s.timezoneAuto && !TZ.test(s.timezone)) out.timezone = "Use a name like Africa/Accra or Europe/London.";
  }
  return out;
}

// ---------- scripts ----------

const wrap = (line: string, note: string) => `:do { ${line}; :put "${note}" } on-error={ :put "Skipped: ${note}" }`;

function portsScript(bridge: string, ports: string[], label: string): string[] {
  return ports.map((p) =>
    wrap(
      `:if ([:len [/interface bridge port find where interface=${p}]] = 0) do={ /interface bridge port add bridge=${bridge} interface=${p} } else={ /interface bridge port set [find where interface=${p}] bridge=${bridge} }`,
      `${p} is a ${label} port`,
    ),
  );
}

export function basicScript(s: RouterSettings): string {
  const lines: string[] = [];
  const wan = s.wanPort;
  // Internet (WAN)
  lines.push(wrap(`/interface bridge port remove [find where interface=${wan}]`, `${wan} is out of every bridge`));
  if (s.wanMode === "dhcp") {
    lines.push(
      wrap(
        `:if ([:len [/ip dhcp-client find where interface=${wan}]] = 0) do={ /ip dhcp-client add interface=${wan} disabled=no }; /ip dhcp-client set [find where interface=${wan}] use-peer-dns=${s.usePeerDns ? "yes" : "no"} use-peer-ntp=${s.usePeerNtp ? "yes" : "no"} add-default-route=yes disabled=no`,
        `${wan} gets its address automatically (DHCP)`,
      ),
    );
    lines.push(wrap(`/ip address remove [find where comment="HotspotPro WAN"]; /ip route remove [find where comment="HotspotPro WAN"]`, "Old fixed WAN address removed"));
  } else {
    lines.push(wrap(`/ip dhcp-client disable [find where interface=${wan}]`, "Automatic address on the WAN turned off"));
    lines.push(wrap(`/ip address remove [find where comment="HotspotPro WAN"]; /ip address add address=${s.wanStaticAddress} interface=${wan} comment="HotspotPro WAN"`, `WAN address set to ${s.wanStaticAddress}`));
    lines.push(wrap(`/ip route remove [find where comment="HotspotPro WAN"]; /ip route add dst-address=0.0.0.0/0 gateway=${s.wanStaticGateway} comment="HotspotPro WAN"`, `Internet gateway set to ${s.wanStaticGateway}`));
  }

  // Hotspot bridge: address, pool, DHCP network, hotspot address and the login name, all from one place.
  const hs = parseLanIp(s.hotspotIp);
  if (!("error" in hs)) {
    lines.push(
      wrap(
        `:local old ""; :do { :set old [/ip address get [find where interface=${HOTSPOT_BRIDGE}] address] } on-error={ }; :local oldGw ""; :if ([:len $old] > 0) do={ :set oldGw [:pick $old 0 [:find $old "/"]] }; /ip address remove [find where interface=${HOTSPOT_BRIDGE}]; /ip address add address=${hs.ip}/${hs.prefix} interface=${HOTSPOT_BRIDGE} comment="HotspotPro"; /ip pool set [find where name=${HOTSPOT_POOL}] ranges=${hs.poolStart}-${hs.poolEnd}; :if ([:len $oldGw] > 0) do={ /ip dhcp-server network remove [find where gateway=$oldGw] }; /ip dhcp-server network remove [find where address=${hs.network}]; /ip dhcp-server network add address=${hs.network} gateway=${hs.ip} dns-server=${s.hotspotDns || hs.ip} comment="HotspotPro"; :do { /ip hotspot profile set [find where default=no] hotspot-address=${hs.ip} } on-error={ }; :do { /ip dns static set [find where comment="HotspotPro login"] address=${hs.ip} } on-error={ }`,
        `Hotspot network is ${hs.network} (router ${hs.ip})`,
      ),
    );
  }
  lines.push(...portsScript(HOTSPOT_BRIDGE, s.hotspotPorts, "captive portal"));
  lines.push(wrap(`/ip dhcp-server set [find where interface=${HOTSPOT_BRIDGE}] disabled=${s.hotspotDhcp ? "no" : "yes"}`, `Hotspot DHCP ${s.hotspotDhcp ? "on" : "off"}`));

  // LAN bridge (no login)
  const lan = parseLanIp(s.lanIp);
  if (!("error" in lan) && (s.lanPorts.length > 0 || s.lanDhcp)) {
    lines.push(
      wrap(
        `:if ([:len [/interface bridge find where name=${LAN_BRIDGE}]] = 0) do={ /interface bridge add name=${LAN_BRIDGE} comment="HotspotPro admin" }; :local old ""; :do { :set old [/ip address get [find where interface=${LAN_BRIDGE}] address] } on-error={ }; :local oldGw ""; :if ([:len $old] > 0) do={ :set oldGw [:pick $old 0 [:find $old "/"]] }; /ip address remove [find where interface=${LAN_BRIDGE}]; /ip address add address=${lan.ip}/${lan.prefix} interface=${LAN_BRIDGE} comment="HotspotPro admin"; :if ([:len [/ip pool find where name=${LAN_POOL}]] = 0) do={ /ip pool add name=${LAN_POOL} ranges=${lan.poolStart}-${lan.poolEnd} } else={ /ip pool set [find where name=${LAN_POOL}] ranges=${lan.poolStart}-${lan.poolEnd} }; :if ([:len $oldGw] > 0) do={ /ip dhcp-server network remove [find where gateway=$oldGw] }; /ip dhcp-server network remove [find where address=${lan.network}]; /ip dhcp-server network add address=${lan.network} gateway=${lan.ip} dns-server=${s.lanDns || lan.ip} comment="HotspotPro admin"; :if ([:len [/ip dhcp-server find where name=hotspotpro-admin-dhcp]] = 0) do={ /ip dhcp-server add name=hotspotpro-admin-dhcp interface=${LAN_BRIDGE} address-pool=${LAN_POOL} disabled=${s.lanDhcp ? "no" : "yes"} } else={ /ip dhcp-server set [find where name=hotspotpro-admin-dhcp] disabled=${s.lanDhcp ? "no" : "yes"} }; :do { /interface list member add list=LAN interface=${LAN_BRIDGE} } on-error={ }`,
        `LAN network is ${lan.network} (router ${lan.ip})`,
      ),
    );
    lines.push(...portsScript(LAN_BRIDGE, s.lanPorts, "LAN"));
  }
  lines.push(':put "Basic network settings applied"');
  return lines.join("\n");
}

export function securityScript(s: RouterSettings): string {
  const lines: string[] = [];
  for (const [key, svc] of Object.entries(s.services) as [ServiceKey, ServiceSetting][]) {
    const enabled = key === "api" ? true : svc.enabled;
    const allowed = svc.allowed ? list(svc.allowed).join(",") : key === "api" || key === "api-ssl" ? "" : list(s.managementIps).join(",");
    const from = allowed ? ` address=${allowed}` : "";
    lines.push(wrap(`/ip service set [find where name=${key}] port=${svc.port} disabled=${enabled ? "no" : "yes"}${from}`, `${SERVICE_LABELS[key]} ${enabled ? `on port ${svc.port}` : "off"}`));
  }
  // The API stays open for the HotspotPro admin network whatever is typed.
  lines.push(wrap(`:local a [/ip service get [find where name=api] address]; :if ([:len $a] > 0 && [:typeof [:find [:tostr $a] "192.168.88.0/24"]] = "nil") do={ /ip service set [find where name=api] address=([:tostr $a] . ",192.168.88.0/24") }`, "HotspotPro keeps its API access"));

  const wanRules = 'comment~"HotspotPro block"';
  lines.push(wrap(`/ip firewall filter remove [find where ${wanRules}]`, "Old blocking rules cleared"));
  if (s.blockUnwanted) {
    const winbox = s.services.winbox;
    lines.push(
      wrap(
        `/ip firewall filter add chain=input connection-state=established,related action=accept comment="HotspotPro block: replies"; /ip firewall filter add chain=input protocol=icmp action=accept comment="HotspotPro block: ping"; /ip firewall filter add chain=input in-interface=!${s.wanPort} action=accept comment="HotspotPro block: inside networks"${winbox.enabled ? `; /ip firewall filter add chain=input protocol=tcp dst-port=${winbox.port} action=accept comment="HotspotPro block: WinBox"` : ""}; /ip firewall filter add chain=input in-interface=${s.wanPort} connection-state=new action=drop comment="HotspotPro block: everything else from the internet"`,
        "Unwanted connections from the internet are blocked",
      ),
    );
  }
  if (s.adminPassword) {
    lines.push(wrap(`/user set [find where name=${s.adminUsername}] password="${s.adminPassword}"`, `Password changed for ${s.adminUsername}`));
  }
  lines.push(':put "Security settings applied"');
  return lines.join("\n");
}

export function dnsScript(s: RouterSettings): string {
  const lines: string[] = [];
  lines.push(
    wrap(
      `/ip dns set servers=${list(s.dnsServers).join(",")} allow-remote-requests=${s.allowRemoteRequests ? "yes" : "no"} cache-size=${s.cacheSize}KiB cache-max-ttl=${s.cacheMaxTtl} query-server-timeout=${s.queryServerTimeout} query-total-timeout=${s.queryTotalTimeout} max-udp-packet-size=${s.maxUdpPacketSize} max-concurrent-queries=${s.maxConcurrentQueries} max-concurrent-tcp-sessions=${s.maxConcurrentTcp}`,
      "DNS settings saved",
    ),
  );
  const servers = [s.ntpPrimary, s.ntpSecondary].filter(Boolean);
  if (s.ntpEnabled) {
    lines.push(
      wrap(
        `/system ntp client set enabled=yes; :do { /system ntp client servers remove [find]; ${servers.map((h) => `/system ntp client servers add address=${h}`).join("; ")} } on-error={ :do { /system ntp client set server-dns-names=${servers.join(",")} } on-error={ } }`,
        `Clock syncs with ${servers.join(" and ")}`,
      ),
    );
  } else {
    lines.push(wrap(`/system ntp client set enabled=no`, "Clock sync turned off"));
  }
  lines.push(
    wrap(
      s.timezoneAuto ? `/system clock set time-zone-autodetect=yes` : `/system clock set time-zone-autodetect=no time-zone-name=${s.timezone}`,
      s.timezoneAuto ? "Time zone detected automatically" : `Time zone set to ${s.timezone}`,
    ),
  );
  lines.push(':put "DNS and time settings applied"');
  return lines.join("\n");
}
