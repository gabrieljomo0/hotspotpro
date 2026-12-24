// Multi-WAN lines for a MikroTik from the site's mode and ISP links.
// Applied on check-in (when the saved config changes) and when Submit queues a job.
//
// Design:
// - DHCP clients install a default route only as a last resort (distance 200), so a rebuild after a
//   restart can never leave the router without a way back to HotspotPro.
// - Every check-in syncs default routes from each ISP gateway (static or DHCP lease). A route that is
//   already right is not touched, so the router's own ping checks are never started over.
// - Failover uses recursive routes via healthCheckIp + check-gateway=ping, in the shared tables too:
//   an ISP modem that still answers while the internet behind it is dead must count as down.
// - Load balancing uses PCC mangle + per-ISP routing tables (RouterOS v7).
// - Only customers who have logged in are shared between ISPs (hotspot=auth, as MikroTik's
//   "Hotspot with PCC" guide says). Marking a phone that has not logged in sends the login page's
//   own traffic to the ISP: the page never opens and the phone has no internet.

import { optionalRos } from "./routeros";

export type IspLink = {
  id?: string;
  label?: string;
  interface: string;
  connectionType?: "DHCP" | "Static";
  gateway?: string;
  /** Static only: this router's own address on the line, e.g. 41.10.0.2/24. */
  address?: string;
  dnsServers?: string;
  healthCheckIp?: string;
  allowRemovalFromBridge?: boolean;
};

export type WanMode = "Single WAN" | "Load Balancing" | "Failover" | "Load Balancing + Failover";

const IFACE = /^(ether|sfp|sfp-sfpplus|sfpplus|lte|wlan|wifi|vlan|pppoe-out)[A-Za-z0-9._-]*$/;
const IPV4 = /^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)$/;

function cleanIface(value: string) {
  const name = value.trim();
  return IFACE.test(name) ? name : "";
}

function cleanIp(value: string | undefined) {
  const ip = (value || "").trim();
  return IPV4.test(ip) ? ip : "";
}

function cleanCidr(value: string | undefined) {
  const [ip, bits, more] = (value || "").trim().split("/");
  if (!IPV4.test(ip) || more !== undefined) return "";
  if (bits === undefined) return `${ip}/24`;
  return /^\d{1,2}$/.test(bits) && Number(bits) >= 1 && Number(bits) <= 32 ? `${ip}/${Number(bits)}` : "";
}

/** Public hosts that answer pings, used when two lines were given the same health check address. */
const CHECK_HOSTS = ["8.8.8.8", "1.1.1.1", "9.9.9.9", "8.8.4.4", "1.0.0.1", "208.67.222.222", "149.112.112.112", "208.67.220.220"];

type Port = {
  name: string;
  address: string;
  dhcp: boolean;
  gateway: string;
  dns: string;
  check: string;
  fromBridge: boolean;
  distance: number;
};

function normalize(mode: WanMode | string | undefined, links: IspLink[] | undefined, managementPort = ""): Port[] {
  const mgmt = managementPort.replace(/[^A-Za-z0-9._-]/g, "");
  const balancing = mode === "Load Balancing" || mode === "Load Balancing + Failover";
  // Single WAN: only the first usable ISP link is configured on the router.
  const raw = Array.isArray(links) ? (mode === "Single WAN" ? links.slice(0, 1) : links) : [];
  const ports = raw
    .map((link) => ({
      name: cleanIface(link.interface || ""),
      dhcp: (link.connectionType || "DHCP") !== "Static",
      gateway: cleanIp(link.gateway),
      address: link.connectionType === "Static" ? cleanCidr(link.address) : "",
      dns: (link.dnsServers || "8.8.8.8,1.1.1.1").replace(/[^0-9.,]/g, "") || "8.8.8.8,1.1.1.1",
      check: cleanIp(link.healthCheckIp) || "8.8.8.8",
      fromBridge: link.allowRemovalFromBridge !== false,
    }))
    .filter((link) => link.name && link.name !== mgmt);

  const unique: Port[] = [];
  const seen = new Set<string>();
  const checks = new Set<string>();
  for (const link of ports) {
    if (seen.has(link.name)) continue;
    seen.add(link.name);
    // Unique probe hosts so recursive /32 routes do not collide across ISPs.
    let check = link.check;
    if (checks.has(check)) check = CHECK_HOSTS.find((host) => !checks.has(host)) || check;
    checks.add(check);
    // Equal distance shares traffic. Rising distance keeps a backup when the primary dies.
    const distance = balancing || unique.length === 0 ? 1 : unique.length + 1;
    unique.push({ ...link, check, distance });
  }
  return unique;
}

/** The ports that really are internet lines, first choice first. */
export const linePorts = (mode: string | undefined, links: IspLink[] | undefined, managementPort = ""): string[] => normalize(mode, links, managementPort).map((p) => p.name);

/** Stable fingerprint so check-in only rewrites clients/mangle when the owner changed Multi-WAN. */
export function multiWanStamp(mode: WanMode | string | undefined, links: IspLink[] | undefined, managementPort = ""): string {
  const ports = normalize(mode, links, managementPort);
  return `${mode || "Single WAN"}|${ports.map((p) => `${p.name}:${p.dhcp ? "d" : "s"}:${p.gateway}:${p.check}:${p.distance}${p.address ? `:${p.address}` : ""}`).join(",")}`;
}

/** Ensure default + table routes exist from each ISP gateway (runs every check-in). */
function routeSyncLines(ports: Port[], balancing: boolean, failover: boolean): string[] {
  return ports.map((link, index) => {
    const mark = index + 1;
    const steps: string[] = [];
    // Resolve gateway: static from the site, otherwise the DHCP lease for this port.
    if (link.gateway) steps.push(`:set hpWanG "${link.gateway}"`);
    else {
      steps.push(
        `:set hpWanG ""`,
        `:do { :set hpWanG [:tostr [/ip dhcp-client get [find where interface=${link.name} comment="HotspotPro WAN"] gateway]] } on-error={ }`,
        // Two modems of the same make often have the same address; the port tells them apart.
        `:local n 0`,
        `:if ([:len $hpWanG] > 0) do={ :foreach c in=[/ip dhcp-client find where comment="HotspotPro WAN"] do={ :do { :if ([:tostr [/ip dhcp-client get $c gateway]] = $hpWanG) do={ :set n ($n + 1) } } on-error={ } } }`,
        `:if ($n > 1) do={ :set hpWanG ($hpWanG . "%${link.name}") }`,
      );
    }
    const main = `HotspotPro WAN ${mark}`;
    const probe = `HotspotPro WAN probe ${mark}`;
    const follow = (comment: string, add: string) =>
      `:local r [/ip route find where comment="${comment}"]; :if ([:len $r] = 0) do={ /ip route add ${add} comment="${comment}" } else={ :if ([:tostr [/ip route get $r gateway]] != $hpWanG) do={ /ip route set $r gateway=$hpWanG } }`;
    const routes = [
      `:do { ${follow(probe, `dst-address=${link.check}/32 gateway=$hpWanG scope=10`)} } on-error={ }`,
      `:do { :if ([:len [/ip route find where comment="${main}"]] = 0) do={ /ip route add dst-address=0.0.0.0/0 gateway=${link.check} target-scope=11 distance=${link.distance}${failover ? " check-gateway=ping" : ""} comment="${main}" } } on-error={ }`,
    ];
    // PCC tables: this ISP first in its own table, backup (distance 2) in every other table.
    if (balancing) {
      ports.forEach((_other, t) => {
        const table = t + 1;
        const comment = `HotspotPro WAN table ${table} via ${mark}`;
        const rest = `routing-table=hpwan${table} distance=${table === mark ? 1 : 2} check-gateway=ping`;
        routes.push(
          failover
            ? optionalRos(`:if ([:len [/ip route find where comment="${comment}"]] = 0) do={ /ip route add dst-address=0.0.0.0/0 gateway=${link.check} target-scope=11 ${rest} comment="${comment}" }`)
            : optionalRos(follow(comment, `dst-address=0.0.0.0/0 gateway=$hpWanG ${rest}`), ["hpWanG"]),
        );
      });
    }
    return `:do { ${steps.join("; ")}; :if ([:len $hpWanG] > 0) do={ ${routes.join("; ")} } } on-error={ }`;
  });
}

/** RouterOS that sets DHCP/static clients, PCC load balancing, and failover routes. */
export function multiWanLines(
  mode: WanMode | string | undefined,
  links: IspLink[] | undefined,
  managementPort = "",
  hotspot = true,
): string[] {
  const unique = normalize(mode, links, managementPort);
  if (unique.length === 0) return [];

  const balancing = mode === "Load Balancing" || mode === "Load Balancing + Failover";
  const failover = (mode === "Failover" || mode === "Load Balancing + Failover") && unique.length > 1;
  const full = multiWanStamp(mode, links, managementPort).replace(/[^A-Za-z0-9|_:,./-]/g, "");
  // Kept short on the router; a cut stamp carries a sum of the whole, so a change to a late line still counts.
  const stamp = full.length <= 120 ? full : `${full.slice(0, 110)}~${[...full].reduce((sum, c) => (sum * 31 + c.charCodeAt(0)) >>> 0, 7).toString(36)}`;
  // Our own numbered routes only. The plain "HotspotPro WAN" route is the fixed address from Router settings.
  const dropRoutes = `:do { /ip route remove [find where comment~"^HotspotPro WAN ."] } on-error={ }`;

  const setup: string[] = [
    dropRoutes,
    // The sharing rules use the routing tables below, so they go first and are added again further down.
    `:do { /ip firewall mangle remove [find where comment~"HotspotPro WAN"] } on-error={ }; :set hpWanMangle ""`,
    `:do { /tool netwatch remove [find where comment~"HotspotPro WAN"] } on-error={ }`,
    optionalRos(`/routing table remove [find where comment="HotspotPro WAN"]`),
    `:do { /ip address remove [find where comment="HotspotPro WAN line"] } on-error={ }`,
    `:do { /ip dhcp-client remove [find where comment="HotspotPro WAN"] } on-error={ }`,
    // Remove the single-WAN client from first setup so Multi-WAN owns the default route and wanip reporting.
    `:do { /ip dhcp-client remove [find where comment="HotspotPro WAN DHCP Client"] } on-error={ }`,
  ];

  unique.forEach((link, index) => {
    const mark = index + 1;
    if (link.fromBridge) {
      setup.push(`:do { /interface bridge port remove [find where interface=${link.name}] } on-error={ }`);
    }
    if (link.dhcp) {
      // The working routes are built in routeSyncLines once the gateway is known; the lease's own route is the last resort.
      setup.push(`:do { /ip dhcp-client remove [find where interface=${link.name}] } on-error={ }`);
      setup.push(
        `:do { /ip dhcp-client add interface=${link.name} disabled=no use-peer-dns=yes use-peer-ntp=yes add-default-route=yes default-route-distance=200 comment="HotspotPro WAN" } on-error={ }`,
      );
    } else if (link.address) {
      setup.push(`:do { /ip address add address=${link.address} interface=${link.name} comment="HotspotPro WAN line" } on-error={ }`);
    }
    // Per-ISP table so PCC can pin connections to one path.
    setup.push(
      optionalRos(`:if ([:len [/routing table find where name="hpwan${mark}"]] = 0) do={ /routing table add name=hpwan${mark} fib comment="HotspotPro WAN" }`),
    );
  });

  // Wait for the first lease, so the routes below can be added in this same check-in.
  if (unique.some((link) => link.dhcp)) {
    setup.push(`:do { :local w 0; :while ($w < 10 && [:len [/ip dhcp-client find where comment="HotspotPro WAN" status=bound]] = 0) do={ :delay 1s; :set w ($w + 1) } } on-error={ }`);
  }

  const fixed = unique.filter((link) => !link.dhcp);
  if (fixed.length > 0) {
    // Name servers of every line, so names still open when the line that owns one of them is down.
    const servers = new Set([...fixed.flatMap((link) => link.dns.split(",")), ...(unique.length > 1 ? ["8.8.8.8", "1.1.1.1"] : [])].filter((ip) => IPV4.test(ip)));
    if (servers.size > 0) setup.push(`:do { /ip dns set allow-remote-requests=yes servers=${[...servers].join(",")} } on-error={ }`);
  }
  // The old fixed route has no health check, so it goes once these lines can carry the internet themselves.
  const oldRoute = `/ip route remove [find where comment="HotspotPro WAN"]`;
  setup.push(
    fixed.some((link) => link.address && link.gateway)
      ? `:do { ${oldRoute} } on-error={ }`
      : `:do { :if ([:len [/ip dhcp-client find where comment="HotspotPro WAN" status=bound]] > 0) do={ ${oldRoute} } } on-error={ }`,
  );

  // Sharing rules have their own stamp: correcting them never touches the ISP ports or drops the internet.
  const mangle: string[] = [];
  if (balancing && unique.length > 1) {
    const add = (rule: string) => mangle.push(optionalRos(`/ip firewall mangle add ${rule}`));
    const auth = hotspot ? " hotspot=auth" : "";
    // Name lookups are answered by this router, so they are never sent down one ISP.
    for (const proto of ["udp", "tcp"]) {
      add(`chain=prerouting in-interface=hotspotpro-bridge protocol=${proto} dst-port=53 action=accept comment="HotspotPro WAN DNS"`);
    }
    // Per-connection classifier: share new connections across ISP links.
    unique.forEach((link, index) => {
      const mark = index + 1;
      add(`chain=prerouting in-interface=${link.name} connection-mark=no-mark action=mark-connection new-connection-mark=hpwan${mark} passthrough=yes comment="HotspotPro WAN in ${mark}"`);
      add(`chain=prerouting dst-address-type=!local in-interface=hotspotpro-bridge${auth} connection-mark=no-mark per-connection-classifier=both-addresses-and-ports:${unique.length}/${index} action=mark-connection new-connection-mark=hpwan${mark} passthrough=yes comment="HotspotPro WAN PCC ${mark}"`);
      add(`chain=prerouting dst-address-type=!local in-interface=hotspotpro-bridge${auth} connection-mark=hpwan${mark} action=mark-routing new-routing-mark=hpwan${mark} passthrough=no comment="HotspotPro WAN route ${mark}"`);
      // Replies to customers (login page, name lookups) stay on the customer side.
      add(`chain=output out-interface=!hotspotpro-bridge connection-mark=hpwan${mark} action=mark-routing new-routing-mark=hpwan${mark} passthrough=no comment="HotspotPro WAN out ${mark}"`);
    });
  }
  const mangleStamp = `m2${hotspot ? "" : "-open"}|${stamp}`;

  const routeStamp = `r2|${stamp}`;

  setup.push(`:set hpWanCfg "${stamp}"`);

  return [
    `# HotspotPro Multi-WAN: ${mode || "Single WAN"}`,
    `:global hpWanCfg`,
    `:global hpWanMangle`,
    `:global hpWanRoutes`,
    `:global hpWanG`,
    // Full rebuild only when the site config fingerprint changed.
    `:if ($hpWanCfg != "${stamp}") do={ ${setup.join("; ")} }`,
    `:if ($hpWanMangle != "${mangleStamp}") do={ ${[`:do { /ip firewall mangle remove [find where comment~"HotspotPro WAN"] } on-error={ }`, ...mangle, `:set hpWanMangle "${mangleStamp}"`].join("; ")} }`,
    // Routes have their own stamp too: correcting them leaves the ISP ports alone and they are added again below.
    `:if ($hpWanRoutes != "${routeStamp}") do={ ${dropRoutes}; :set hpWanRoutes "${routeStamp}" }`,
    // FastTrack skips the sharing rules, so it must leave shared connections alone (as MikroTik's PCC guide says).
    ...(mangle.length > 0
      ? [`:do { :foreach f in=[/ip firewall filter find where action=fasttrack-connection] do={ :do { :if ([:tostr [/ip firewall filter get $f connection-mark]] != "no-mark") do={ /ip firewall filter set $f connection-mark=no-mark } } on-error={ } } } on-error={ }`]
      : []),
    // Every ISP port shares its internet. A reprovision points this rule at the first port only.
    ...unique.map((link) =>
      `:do { :if ([:len [/ip firewall nat find where comment="HotspotPro NAT" out-interface=${link.name}]] = 0) do={ /ip firewall nat add chain=srcnat out-interface=${link.name} action=masquerade comment="HotspotPro NAT" } } on-error={ }`),
    // Always sync routes — DHCP gateways often appear a few seconds after the client is created.
    ...routeSyncLines(unique, balancing, failover),
  ];
}

/** up = working, cable = nothing plugged in, address = no address from the provider, dead = connected but no internet. */
export const LINE_STATES = ["up", "cable", "address", "dead"] as const;
export type LineState = (typeof LINE_STATES)[number];

/**
 * Every third check-in the router tests each line by itself and tells the site when one changed (and every
 * ten minutes anyway). The health check host of a line is only reachable through that line, so a ping to it
 * tests that line alone. Goes last in the check-in: nothing waits for it and a failure changes nothing.
 */
export function lineReportLines(mode: WanMode | string | undefined, links: IspLink[] | undefined, managementPort: string, origin: string, token: string): string[] {
  const ports = normalize(mode, links, managementPort);
  if (ports.length === 0) return [];
  const tls = origin.startsWith("https:") ? " check-certificate=no" : "";
  const tests = ports.map((link, index) =>
    `:do { :local x "cable"; :if ([/interface get [find where name="${link.name}"] running]) do={ :set x "address"; ` +
      `:if ([:len [/ip route find where comment="HotspotPro WAN probe ${index + 1}" && active]] > 0) do={ :set x "dead"; ` +
      `:if ([/ping ${link.check} count=3 interval=300ms] > 0) do={ :set x "up" } } }; :set s ($s . "${index ? "," : ""}${link.name}:" . $x) } on-error={ }`);
  return [
    `:global hpLineN`,
    `:global hpLineSt`,
    `:if ([:typeof $hpLineN] != "num") do={ :set hpLineN 0 }`,
    `:if ([:typeof $hpLineSt] != "str") do={ :set hpLineSt "" }`,
    `:do { :if (($hpLineN % 3) = 0) do={ :local s ""; ${tests.join("; ")}; :if ([:len $s] > 0 && ($s != $hpLineSt || $hpLineN >= 60)) do={ /tool fetch url=("${origin}/api/provision/${token}/lines?s=" . $s) keep-result=no${tls}; :set hpLineSt $s; :set hpLineN 0 } } } on-error={ }`,
    `:set hpLineN ($hpLineN + 1)`,
  ];
}
