// PPPoE customers: fixed-line subscribers (fibre / cable / their own router) with a username and
// password and a monthly plan. The dashboard keeps them in the "pppoeCustomers" state; each router
// check-in puts the ones on that router onto it as /ppp secret (and, when the customer may also use
// the hotspot, as a /ip hotspot user). A customer whose paid-up date has passed is switched off on
// the router at the next check-in, and back on as soon as a payment moves the date forward.

import { voucherOnlyLogin } from "./hotspotPages";
import { profileName } from "./localUsers";
import { type Pkg, list, rosRate } from "./packages";
import { getState, setState } from "./store";

export type PppoeCustomer = {
  id: string;
  name: string;
  phone?: string;
  location?: string;
  username: string;
  password: string;
  packageId: string;
  routerIp: string;
  /** "pppoe": wired dial-in only; "hotspot": the Wi-Fi login page only; "both". */
  connectBy?: "pppoe" | "hotspot" | "both";
  /** Login code for the hotspot page (the page may ask for a code only). */
  hotspotCode?: string;
  /** Owner switched the line off by hand. */
  suspended?: boolean;
  /** Paid up until (ms). Past this the line is off until the next payment. */
  dueAtMs: number;
};

/** Comment on everything this file puts on a router. "HP:" so Reset to defaults clears it too. */
const TAG = "HP:pppoe";
/** Re-send everything now and then, so a secret removed by hand on the router comes back. */
const FULL_EVERY_MS = 30 * 60 * 1000;
const BATCH = 60;

type SyncRow = { sigs: Record<string, string>; fullAt?: number };

function quote(value: string) {
  return `"${value.replace(/[\\"$\r\n]/g, "")}"`;
}

/** Usernames, passwords and codes: what RouterOS and the login page accept without escaping. */
export function cleanCredential(value: unknown, max = 32) {
  return String(value ?? "").replace(/[^A-Za-z0-9._@-]/g, "").slice(0, max);
}

function customers(): PppoeCustomer[] {
  const value = getState("pppoeCustomers")?.value;
  return Array.isArray(value) ? (value as PppoeCustomer[]).filter((c) => c && c.username && c.routerIp) : [];
}

export function routerHasPppoeCustomers(routerIp: string) {
  return customers().some((c) => c.routerIp === routerIp);
}

function syncFile(): Record<string, SyncRow> {
  return (getState("pppoeSync")?.value as Record<string, SyncRow> | undefined) ?? {};
}

export function forgetPppoeSync(token: string) {
  const file = syncFile();
  if (!(token in file)) return;
  const next = { ...file };
  delete next[token];
  setState("pppoeSync", next, "server");
}

export function pppoeLineIsOn(c: PppoeCustomer, now = Date.now()) {
  return !c.suspended && Number(c.dueAtMs) > now;
}

function pppProfile(pkg: Pkg | null) {
  return `hp-ppp-${profileName(pkg, "plan")}`.slice(0, 40);
}

type Account = { key: string; lines: string[]; sig: string; remove: string[] };

function accountFor(c: PppoeCustomer, pkg: Pkg | null, pin: boolean, now: number, locked = false): Account[] {
  const on = !locked && pppoeLineIsOn(c, now);
  const by = c.connectBy ?? "pppoe";
  const user = cleanCredential(c.username);
  const pass = cleanCredential(c.password, 64) || user;
  const out: Account[] = [];
  const rate = `${rosRate(pkg?.uploadMbps)}/${rosRate(pkg?.downloadMbps)}`;

  if (by !== "hotspot" && user) {
    const prof = quote(pppProfile(pkg));
    const lines = [
      // A plan profile that copies the PPPoE network (addresses, DNS) from the setup, with the plan's speed.
      `:do { :if ([:len [/ppp profile find where name=${prof}]] = 0) do={ /ppp profile add name=${prof} copy-from=hotspotpro-pppoe } } on-error={ :do { :if ([:len [/ppp profile find where name=${prof}]] = 0) do={ /ppp profile add name=${prof} local-address=hotspotpro-pppoe-pool remote-address=hotspotpro-pppoe-pool } } on-error={ } }`,
      `:do { /ppp profile set [find where name=${prof}] rate-limit=${rate} only-one=yes } on-error={ }`,
      `:do { :local s [/ppp secret find where name=${quote(user)}]; :if ([:len $s] = 0) do={ /ppp secret add name=${quote(user)} password=${quote(pass)} service=pppoe profile=${prof} disabled=${on ? "no" : "yes"} comment="${TAG}" } else={ /ppp secret set $s password=${quote(pass)} service=pppoe profile=${prof} disabled=${on ? "no" : "yes"} comment="${TAG}" } } on-error={ :log warning ("HotspotPro: PPPoE account failed for " . ${quote(user)}) }`,
    ];
    // Switched off: also end a line that is up right now.
    if (!on) lines.push(`:do { /ppp active remove [find where name=${quote(user)}] } on-error={ }`);
    out.push({ key: `p:${user}`, lines, sig: `${pass}|${prof}|${rate}|${on}`, remove: [] });
  }

  const code = cleanCredential(c.hotspotCode) || user;
  if (by !== "pppoe" && code) {
    const hsProf = quote(profileName(pkg, "default"));
    const secret = quote(pin ? code : pass);
    const lines = [
      `:do { :local pr ${hsProf}; :if ([:len [/ip hotspot user profile find where name=${hsProf}]] = 0) do={ :set pr "default" }; :local u [/ip hotspot user find where name=${quote(code)}]; :if ([:len $u] = 0) do={ /ip hotspot user add name=${quote(code)} password=${secret} profile=$pr limit-uptime=0s limit-bytes-total=0 disabled=${on ? "no" : "yes"} comment="${TAG}" } else={ /ip hotspot user set $u password=${secret} profile=$pr limit-uptime=0s limit-bytes-total=0 disabled=${on ? "no" : "yes"} comment="${TAG}" } } on-error={ :log warning ("HotspotPro: hotspot login failed for PPPoE customer " . ${quote(code)}) }`,
    ];
    if (!on) lines.push(`:do { /ip hotspot active remove [find where user=${quote(code)}] } on-error={ }`);
    out.push({ key: `h:${code}`, lines, sig: `${secret}|${hsProf}|${rate}|${on}`, remove: [] });
  }
  return out;
}

function removeLines(key: string) {
  const name = quote(key.slice(2));
  return key.startsWith("p:")
    ? [
        `:do { /ppp active remove [find where name=${name}] } on-error={ }`,
        `:do { /ppp secret remove [find where name=${name} comment="${TAG}"] } on-error={ }`,
      ]
    : [
        `:do { /ip hotspot active remove [find where user=${name}] } on-error={ }`,
        `:do { /ip hotspot user remove [find where name=${name} comment="${TAG}"] } on-error={ }`,
      ];
}

/**
 * RouterOS for one check-in: add or change the PPPoE (and hotspot) accounts of this router's
 * customers that are new or changed since the last check-in, switch off the ones past their date,
 * and remove the ones deleted on the site. Then report who is dialled in right now.
 */
/** Who is dialled in (PPPoE) right now, for the Online column on the dashboard. Sent at every check-in. */
export function pppoeReportLine(token: string, routerIp: string, origin: string | undefined): string | null {
  if (!origin || !customers().some((c) => c.routerIp === routerIp)) return null;
  const tls = origin.startsWith("https://") ? " check-certificate=no" : "";
  return `:do { :local p ""; :local n 0; :foreach i in=[/ppp active find where service=pppoe] do={ :if ($n < 200) do={ :set p ($p . "," . [/ppp active get $i name]); :set n ($n + 1) } }; /tool fetch url=("${origin}/api/provision/${token}/ppp?users=" . $p) output=none${tls} } on-error={ }`;
}

/** Routers whose customers did not all fit in the last check-in. */
const unsent = new Set<string>();
export const pppoeUnsent = (token: string) => unsent.has(token);

export function pppoeLines(token: string, routerIp: string, origin: string | undefined, now = Date.now(), locked = false): string[] {
  const file = syncFile();
  const row = file[token];
  const mine = customers().filter((c) => c.routerIp === routerIp);
  if (mine.length === 0 && !row) return [];

  const packages = list<Pkg>("packages");
  const pin = voucherOnlyLogin(token);
  const wanted = mine.flatMap((c) => accountFor(c, packages.find((p) => p.id === c.packageId) ?? null, pin, now, locked));
  const full = !row || now - (row.fullAt ?? 0) >= FULL_EVERY_MS;
  const before = row?.sigs ?? {};
  const changed = wanted.filter((a) => full || before[a.key] !== a.sig).slice(0, BATCH);
  if (changed.length === BATCH) unsent.add(token); else unsent.delete(token);
  const keys = new Set(wanted.map((a) => a.key));
  const gone = Object.keys(before).filter((k) => !keys.has(k)).slice(0, BATCH);

  const lines: string[] = [];
  if (changed.length || gone.length) lines.push(`# HotspotPro PPPoE customers`);
  for (const a of changed) lines.push(...a.lines);
  for (const k of gone) lines.push(...removeLines(k));

  const sigs: Record<string, string> = {};
  for (const a of wanted) {
    // Only what was actually sent counts as on the router (the rest goes next check-in).
    if (changed.includes(a)) sigs[a.key] = a.sig;
    else if (before[a.key] !== undefined) sigs[a.key] = before[a.key]!;
  }
  for (const k of Object.keys(before)) if (!keys.has(k) && !gone.includes(k)) sigs[k] = before[k]!;
  const nextRow: SyncRow = { sigs, fullAt: full ? now : row?.fullAt };
  const same =
    row &&
    row.fullAt === nextRow.fullAt &&
    Object.keys(sigs).length === Object.keys(before).length &&
    Object.entries(sigs).every(([k, v]) => before[k] === v);
  if (!same) {
    const next = { ...file };
    if (mine.length === 0 && Object.keys(sigs).length === 0) delete next[token];
    else next[token] = nextRow;
    setState("pppoeSync", next, "server");
  }

  const report = pppoeReportLine(token, routerIp, origin);
  if (report) lines.push(report);
  return lines;
}

/** The router's report of who is dialled in. Saved on the router row only when it changed. */
export function notePppOnline(token: string, users: string[]) {
  const value = getState("routers")?.value;
  if (!Array.isArray(value)) return;
  const rows = value as Record<string, unknown>[];
  const row = rows.find((r) => r && r.provisioningToken === token);
  if (!row) return;
  const sorted = [...new Set(users)].sort();
  const before = Array.isArray(row.pppOnline) ? (row.pppOnline as string[]) : [];
  if (before.length === sorted.length && before.every((u, i) => u === sorted[i])) return;
  setState("routers", rows.map((r) => (r === row ? { ...r, pppOnline: sorted, pppSeenAtMs: Date.now() } : r)), "router");
}
