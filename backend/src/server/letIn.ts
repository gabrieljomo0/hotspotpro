// A customer's time, data or package was changed on the site: make the router follow at once.
// The router learns how much a phone may use only when it signs in, so more time given later did nothing
// for a phone that was online, and one that had run out stayed out. Here the router signs the phone in
// again by itself, with the voucher's new limits. The customer does not type the code again.
//   (RouterOS 6.34+: /ip hotspot active login user= password= mac-address= ip=)

import { ensureOneLocalUser } from "./localUsers";
import { deviceRule, findPackageByName, findVoucher, list, normalizeMac, type Vch } from "./packages";
import { decide, radiusCloudEnabled, siteRouterIp } from "./radius";
import { jobsFor, queueJob, sessionsFor } from "./store";

type RouterRow = { ip?: string; provisioningToken?: string; loginMode?: string; liveUsers?: unknown };
const BY = "server:let-in";
/** Several customers changed together share one command, up to this size (about half a minute of work for the router). */
const MAX_SCRIPT = 8_000;
const quote = (s: string) => `"${s.replace(/[\\"$\r\n]/g, "")}"`;

/** The phones this voucher belongs to: the one it is tied to, else the last ones that used it. */
export function phonesOf(v: Vch): string[] {
  const bound = normalizeMac(v.boundMac);
  if (bound) return [bound];
  const rule = deviceRule(findPackageByName(v.packageName), (v as { devices?: number }).devices);
  const seen = [...sessionsFor(v.code)].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)).map((s) => normalizeMac(s.callingStation));
  const rows = list<{ voucherUsername?: string; macAddress?: string }>("activeUsers").filter((r) => String(r?.voucherUsername ?? "").toLowerCase() === v.code.toLowerCase()).map((r) => normalizeMac(r.macAddress));
  return [...new Set([...rows, ...seen].filter(Boolean))].slice(0, rule.mode === "switch" ? 1 : Math.min(5, Math.max(1, rule.devices)));
}

/** The router the customer is on, else the last one they used. */
export function routerOf(v: Vch): RouterRow | null {
  const code = v.code.toLowerCase();
  const routers = list<RouterRow>("routers").filter((r) => r?.ip && r.provisioningToken);
  const at = (ip: string | null | undefined) => (ip ? routers.find((r) => r.ip === ip) : undefined);
  const last = [...sessionsFor(v.code)].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))[0];
  return at(list<{ voucherUsername?: string; routerIp?: string }>("activeUsers").find((r) => String(r?.voucherUsername ?? "").toLowerCase() === code)?.routerIp)
    ?? routers.find((r) => Array.isArray(r.liveUsers) && r.liveUsers.some((u) => String(u).toLowerCase() === code))
    ?? at(last ? last.gatewayIp ?? siteRouterIp(last.routerIp, last.nasIdentifier) : null)
    ?? at(v.firstRouterIp) ?? null;
}

/** Voucher codes (small letters) that are online now. */
export function onlineCodes(): Set<string> {
  const out = new Set<string>();
  for (const r of list<RouterRow>("routers")) if (Array.isArray(r?.liveUsers)) for (const u of r.liveUsers) out.add(String(u).toLowerCase());
  for (const r of list<{ voucherUsername?: string; status?: string }>("activeUsers")) if (r?.voucherUsername && r.status === "Online") out.add(r.voucherUsername.toLowerCase());
  return out;
}

/** RouterOS lines: sign these phones in again with this voucher. */
export function letInLines(user: string, password: string, macs: string[]): string[] {
  const u = quote(user), p = quote(password);
  const login = (mac: string, ip: string) => `:do { /ip hotspot active login user=${u} password=${p} mac-address=${mac} ip=${ip} } on-error={ }`;
  const lines = [
    // Online now: out and straight back in, which is when the router takes the new limits.
    `:do { :foreach a in=[/ip hotspot active find where user=${u}] do={ :local hpM [/ip hotspot active get $a mac-address]; :local hpI [/ip hotspot active get $a address]; /ip hotspot active remove $a; :delay 1s; ${login("$hpM", "$hpI")} } } on-error={ }`,
  ];
  if (macs.length === 0) return lines;
  lines.push(`:delay 2s`);
  for (const mac of macs) {
    const missing = `[:len [/ip hotspot active find where mac-address=${mac}]] = 0`;
    // On the Wi-Fi but not signed in (it had run out): sign it in.
    lines.push(`:do { :if (${missing}) do={ :foreach h in=[/ip hotspot host find where mac-address=${mac}] do={ :local hpI [/ip hotspot host get $h address]; ${login(mac, "$hpI")} } } } on-error={ }`);
  }
  lines.push(`:delay 3s`);
  for (const mac of macs) {
    // Still not in: off the Wi-Fi for a moment, so the login page opens by itself when it comes back.
    lines.push(`:do { :if ([:len [/ip hotspot active find where mac-address=${mac}]] = 0) do={ :foreach hpW in={"/interface wifi";"/interface wifiwave2";"/interface wireless"} do={ :do { :local f [:parse ($hpW . " registration-table remove [find where mac-address=${mac}]")]; $f } on-error={ } } } } on-error={ }`);
  }
  return lines;
}

/** Call after a voucher was changed. True when the router was told. */
export function letIn(code: string, now = Date.now()): boolean {
  const v = findVoucher(code);
  // Nobody has signed in with it yet: there is no phone to let in.
  if (!v || !v.activatedAtMs) return false;
  const router = routerOf(v);
  if (!router?.provisioningToken || !router.ip) return false;
  const macs = phonesOf(v);
  if (!decide(v, () => true, macs[0], now).ok) return false;
  const name = v.code.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32);
  const password = v.password || v.code;
  const cloud = radiusCloudEnabled() && router.loginMode === "cloud";
  const body = [
    // Vouchers kept on the router: its copy gets the new limits first. The phone's login cookie stays.
    ...(cloud ? [] : ensureOneLocalUser(router.provisioningToken, router.ip, v.code, now, { password }).filter((l) => !l.includes("/ip hotspot cookie remove"))),
    ...letInLines(name, password, macs),
  ].join("\n") + "\n";
  const waiting = jobsFor(router.provisioningToken).find((j) => j.by === BY && j.status === "queued" && !j.sentAt);
  if (waiting && waiting.script.length + body.length < MAX_SCRIPT) {
    if (!waiting.script.includes(body)) waiting.script += body;
    return true;
  }
  return queueJob(router.provisioningToken, `# hotspotpro-action:let-in\n${body}`, BY).status === "queued";
}
