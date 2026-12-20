// Site blocking: a business lists websites its WiFi customers may not open (and can switch on the
// adult-content filter). The lists reach every router of the business through the check-in:
//  - each blocked site is answered with 0.0.0.0 by the router's DNS (the site and all its sub-sites),
//    and its secure (https) connections are refused by name (TLS SNI), so typing an address or using
//    another DNS does not get around it;
//  - the adult filter makes the router ask Cloudflare for Families (1.1.1.3), which refuses adult sites
//    and malware;
//  - customers' own DNS settings are sent to the router, so the lists apply to every phone.
// The check-in only carries a short marker; a router downloads its list (/api/provision/<token>/blocklist)
// when the marker it holds differs, so a long list does not make every check-in heavier.
//
// It is an add-on. While Super admin → Website → Site blocking is not charged, it is free for every
// business. When charging is switched on, every business gets the free days set there, counted from
// that moment; after that it works only while paid (monthly, on Paystack like the subscription).

import crypto from "node:crypto";
import { getState, getTenant, platformSettings, setPlatformSettings, updateTenant } from "./store";

const DAY = 86400000;
export const SITE_BLOCK_MAX = 300;
const FAMILY_DNS = "1.1.1.3,1.0.0.3";
const NORMAL_DNS = "8.8.8.8,1.1.1.1";
const MARK = "hotspotpro-block-mark";
const TAG = "HotspotPro block";

export type SiteBlockSettings = { adult: boolean; domains: string[] };

/** "https://www.Example.com/page" -> "example.com"; null when it is not a website address. */
export function cleanDomain(raw: unknown): string | null {
  let d = String(raw ?? "").trim().toLowerCase();
  d = d.replace(/^[a-z]+:\/\//, "").replace(/[/?#:].*$/, "").replace(/^\*\./, "").replace(/^www\./, "").replace(/\.$/, "");
  if (d.length > 200) return null;
  return /^(?!-)[a-z0-9-]{1,63}(\.(?!-)[a-z0-9-]{1,63})+$/.test(d) && /[a-z]/.test(d.split(".").pop() ?? "") ? d : null;
}

/** What the business chose (Settings → Site blocking). */
export function blockSettings(): SiteBlockSettings {
  const v = getState("siteBlocking")?.value as Partial<SiteBlockSettings> | undefined;
  const domains = [...new Set((Array.isArray(v?.domains) ? v.domains : []).map(cleanDomain).filter((d): d is string => !!d))].slice(0, SITE_BLOCK_MAX);
  return { adult: v?.adult === true, domains };
}

export function siteBlockPlan() {
  const p = platformSettings().siteBlock;
  const price = Number(p?.price);
  const freeDays = Number(p?.freeDays);
  return {
    charging: !!p?.on,
    since: p?.since ?? null,
    price: Number.isFinite(price) && price > 0 ? price : 5,
    freeDays: Number.isFinite(freeDays) && freeDays >= 0 ? Math.round(freeDays) : 14,
  };
}

export function setSiteBlockPlan(patch: { on?: boolean; price?: number; freeDays?: number }): { error: string } | ReturnType<typeof siteBlockPlan> {
  const before = platformSettings().siteBlock ?? { on: false };
  const next = { ...before };
  if (patch.price !== undefined) {
    if (!Number.isFinite(patch.price) || patch.price <= 0 || patch.price > 10000) return { error: "Enter a monthly price above 0." };
    next.price = Math.round(patch.price * 100) / 100;
  }
  if (patch.freeDays !== undefined) {
    if (!Number.isFinite(patch.freeDays) || patch.freeDays < 0 || patch.freeDays > 365) return { error: "Free days must be between 0 and 365." };
    next.freeDays = Math.round(patch.freeDays);
  }
  if (patch.on !== undefined && patch.on !== !!before.on) {
    next.on = patch.on;
    // Free days count from the moment charging is switched on.
    if (patch.on) next.since = Date.now();
  }
  setPlatformSettings({ siteBlock: next });
  return siteBlockPlan();
}

export type SiteBlockAccess = { active: boolean; mode: "free" | "trial" | "paid" | "expired"; untilMs: number | null; trialEndsMs: number | null };

/** May this business's routers block sites right now? */
export function siteBlockAccess(tenantId: string, now = Date.now()): SiteBlockAccess {
  const plan = siteBlockPlan();
  if (!plan.charging) return { active: true, mode: "free", untilMs: null, trialEndsMs: null };
  const trialEnds = (plan.since ?? now) + plan.freeDays * DAY;
  const paid = getTenant(tenantId)?.siteBlockUntilMs ?? 0;
  if (paid >= now) return { active: true, mode: "paid", untilMs: paid, trialEndsMs: trialEnds };
  if (trialEnds > now) return { active: true, mode: "trial", untilMs: trialEnds, trialEndsMs: trialEnds };
  return { active: false, mode: "expired", untilMs: Math.max(paid, trialEnds) || null, trialEndsMs: trialEnds };
}

/** A paid month (or more): added after whatever is still running (paid time or free days). */
export function extendSiteBlock(tenantId: string, months: number, now = Date.now()) {
  const access = siteBlockAccess(tenantId, now);
  const base = Math.max(now, access.untilMs ?? 0);
  updateTenant(tenantId, { siteBlockUntilMs: base + months * 30 * DAY });
}

/** What the routers should be doing now: nothing when not allowed or nothing chosen. */
function effective(tenantId: string | null): SiteBlockSettings {
  const s = blockSettings();
  if (!tenantId || !siteBlockAccess(tenantId).active) return { adult: false, domains: [] };
  return s;
}

/** Marker for the current lists; "" = nothing blocked (a router that never blocked anything has "" too). */
export function blockHash(tenantId: string | null): string {
  const e = effective(tenantId);
  if (!e.adult && e.domains.length === 0) return "";
  return crypto.createHash("sha1").update(JSON.stringify(e)).digest("hex").slice(0, 12);
}

const esc = (v: string) => v.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\$/g, "\\$");

/** The RouterOS file a router imports to bring its blocking up to date (removes the old lists first). */
export function blockScript(tenantId: string | null): string {
  const e = effective(tenantId);
  const hash = blockHash(tenantId);
  const on = e.adult || e.domains.length > 0;
  const lines = [
    `:global hpBlockIf "hotspotpro-bridge"`,
    `:global hpBlockIf; :do { :set hpBlockIf [/ip hotspot get [find where name=hotspotpro] interface] } on-error={ }`,
    `:do { /ip dns static remove [find where comment="${TAG}"] } on-error={ }`,
    `:do { /ip firewall filter remove [find where comment="${TAG}"] } on-error={ }`,
    `:do { /ip firewall nat remove [find where comment="${TAG} DNS"] } on-error={ }`,
  ];
  if (on) {
    // Customers' phones ask the router, whatever DNS they have set.
    for (const proto of ["udp", "tcp"]) {
      lines.push(`:global hpBlockIf; :do { /ip firewall nat add chain=dstnat in-interface=$hpBlockIf protocol=${proto} dst-port=53 action=redirect to-ports=53 comment="${TAG} DNS" } on-error={ }`);
    }
  }
  for (const d of e.domains) {
    const re = `(^|\\\\.)${d.replace(/\./g, "\\\\.")}\\$`;
    lines.push(`:do { /ip dns static add name="${esc(d)}" address=0.0.0.0 match-subdomain=yes ttl=5m comment="${TAG}" } on-error={ :do { /ip dns static add regexp="${re}" address=0.0.0.0 ttl=5m comment="${TAG}" } on-error={ } }`);
    for (const host of [d, `*.${d}`]) {
      // Above every other forward rule, so an "accept established" rule cannot let the https start through.
      lines.push(`:global hpBlockIf; :do { /ip firewall filter add chain=forward in-interface=$hpBlockIf protocol=tcp dst-port=443 tls-host="${esc(host)}" action=reject reject-with=tcp-reset comment="${TAG}" place-before=0 } on-error={ :do { /ip firewall filter add chain=forward in-interface=$hpBlockIf protocol=tcp dst-port=443 tls-host="${esc(host)}" action=reject reject-with=tcp-reset comment="${TAG}" } on-error={ } }`);
    }
  }
  if (e.adult) {
    lines.push(`:do { /ip dns set servers=${FAMILY_DNS} } on-error={ }`);
  } else {
    // Back to the usual servers only if the family filter was what this set.
    lines.push(`:do { :if ([:tostr [/ip dns get servers]] ~ "1.1.1.3") do={ /ip dns set servers=${NORMAL_DNS} } } on-error={ }`);
  }
  lines.push(`:do { /ip dns cache flush } on-error={ }`);
  lines.push(`:do { :if ([:len [/system script find where name=${MARK}]] = 0) do={ /system script add name=${MARK} source="${hash}" } else={ /system script set [find where name=${MARK}] source="${hash}" } } on-error={ }`);
  lines.push(`:put "HotspotPro: site blocking ${on ? `updated (${e.domains.length} site(s)${e.adult ? ", adult filter on" : ""})` : "off"}."`);
  return lines.join("\n") + "\n";
}

/** The one check-in line: download the list only when the router's marker is out of date. */
export function blockCheckLine(tenantId: string | null, origin: string, token: string): string {
  const hash = blockHash(tenantId);
  const tls = origin.startsWith("https:") ? " check-certificate=no" : "";
  return `:do { :local m ""; :do { :set m [/system script get [find where name=${MARK}] source] } on-error={ }; :if ($m != "${hash}") do={ /tool fetch url="${origin}/api/provision/${token}/blocklist" dst-path=hotspotpro-block.rsc${tls}; :delay 1s; :local f "hotspotpro-block.rsc"; :if ([:len [/file find where name=("flash/" . $f)]] > 0) do={ :set f ("flash/" . $f) }; /import file-name=$f } } on-error={ :log warning "HotspotPro: site blocking update will try again" }`;
}
