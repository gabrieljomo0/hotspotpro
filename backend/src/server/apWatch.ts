// Access points and other devices the owner added (Configuration -> Access Points), watched by their router.
// At each check-in the router pings every added device that has an IP and is linked to it, then posts
// back which ones answered. The result is kept on the router row as `apStatus`, keyed by IP:
//   { online, checkedAt, lastSeenAt? }   lastSeenAt = the last time it answered.
// Devices that announce themselves (MNDP/LLDP/CDP) are also seen in `neighbors`; the dashboard uses both.

import { getState, setState } from "./store";

type Row = Record<string, unknown>;
export type ApPing = { online: boolean; checkedAt: string; lastSeenAt?: string };

const IPV4 = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/;
const MAX = 20;

/** The IPs of the added devices linked to this router (at most 20). */
export function watchedIps(routerIp: string): string[] {
  const list = getState("accessPoints")?.value;
  if (!Array.isArray(list) || !routerIp) return [];
  const ips = (list as Row[])
    .filter((ap) => ap && ap.routerIp === routerIp && typeof ap.ipAddress === "string" && IPV4.test(ap.ipAddress.trim()))
    .map((ap) => String(ap.ipAddress).trim());
  return [...new Set(ips)].slice(0, MAX);
}

/** The check-in line: ping each device twice and post "ip,ip,..." of the ones that answered. */
export function apPingLine(origin: string, token: string, tls: string, routerIp: string): string | null {
  const ips = watchedIps(routerIp);
  if (!ips.length) return null;
  const list = ips.map((ip) => `"${ip}"`).join(";");
  return `:do { :local hpUp ""; :foreach a in={${list}} do={ :do { :if ([/ping $a count=2 interval=300ms] > 0) do={ :set hpUp ($hpUp . $a . ",") } } on-error={ } }; /tool fetch url="${origin}/api/provision/${token}/aps" http-method=post http-header-field="Content-Type: text/plain" http-data=("up=" . $hpUp) keep-result=no${tls} } on-error={ }`;
}

/** Record a ping round: every watched IP is marked on or off. */
export function recordApPings(token: string, upText: string) {
  const value = getState("routers")?.value;
  if (!Array.isArray(value)) return false;
  const up = new Set(upText.split(",").map((s) => s.trim()).filter((s) => IPV4.test(s)));
  const now = new Date().toISOString();
  let found = false;
  const next = (value as Row[]).map((row) => {
    if (!row || row.provisioningToken !== token) return row;
    found = true;
    const ips = watchedIps(String(row.ip ?? ""));
    const before = (row.apStatus && typeof row.apStatus === "object" ? row.apStatus : {}) as Record<string, ApPing>;
    const apStatus: Record<string, ApPing> = {};
    for (const ip of ips) {
      const online = up.has(ip);
      apStatus[ip] = { online, checkedAt: now, lastSeenAt: online ? now : before[ip]?.lastSeenAt };
    }
    return { ...row, apStatus };
  });
  if (found) setState("routers", next, "router");
  return found;
}
