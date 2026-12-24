// Site blocking: for each router, a business lists websites its WiFi customers may not open (and can switch on the
// filters). Every router has its own switches and list, and gets them through its check-in:
//  - each blocked site is answered with 0.0.0.0 by the router's DNS (the site and all its sub-sites),
//    and its secure (https) connections are refused by name (TLS SNI), so typing an address or using
//    another DNS does not get around it;
//  - the adult filter makes the router ask Cloudflare for Families (1.1.1.3), which refuses adult sites
//    and malware;
//  - "protect", the one switch for a shared line such as Starlink: the adult filter, torrent and pirated film sites,
//    torrent traffic itself, and the encrypted DNS that would get around all of this. A VPN still can;
//  - customers' own DNS settings are sent to the router, so the lists apply to every phone.
// The check-in only carries a short marker; a router downloads its list (/api/provision/<token>/blocklist)
// when the marker it holds differs, so a long list does not make every check-in heavier.
//
// It is an add-on. While Super admin → Website → Site blocking is not charged, it is free for every
// business. When charging is switched on, every business gets the free days set there, counted from
// that moment; after that it works only while paid (monthly, on Paystack like the subscription).

import crypto from "node:crypto";
import { isLoginGateway } from "./cloudGateway";
import { getState, getTenant, platformSettings, setPlatformSettings, setState, updateTenant } from "./store";

const DAY = 86400000;
export const SITE_BLOCK_MAX = 300;
const FAMILY_DNS = "1.1.1.3,1.0.0.3";
const NORMAL_DNS = "8.8.8.8,1.1.1.1";
const MARK = "hotspotpro-block-mark";
const TAG = "HotspotPro block";

export type SiteBlockSettings = { adult: boolean; protect: boolean; domains: string[] };

/** Raise when the lists below change, so routers that use them fetch the new ones. */
const PROTECT_VERSION = 1;
/** Any address with one of these in it: these sites keep moving to new addresses with the same name. */
export const PIRACY_WORDS = ["torrent", "piratebay", "1337x", "rarbg", "fmovies", "123movies", "putlocker", "soap2day", "gomovies", "fzmovies", "netnaija", "o2tvseries", "solarmovie", "yesmovies", "popcorntime", "kickassanime"];
/** Known ones whose name is too short or common to look for inside other addresses. */
export const PIRACY_SITES = [
  "yts.mx", "yts.lt", "yts.am", "yts.bz", "yts.rs", "yify-movies.net", "eztv.re", "eztv.it", "eztvx.to", "eztv.wf", "nyaa.si", "sukebei.nyaa.si", "rutracker.org", "rutracker.net", "rutor.info", "magnetdl.com",
  "zooqle.com", "demonoid.is", "bt4g.org", "bt4gprx.com", "btdig.com", "snowfl.com", "tpb.party", "thepiratebay.org", "ext.to", "nkiri.com", "tfpdl.se", "hdtoday.tv", "flixhq.to", "bflix.to", "sflix.to", "cineby.app", "lookmovie2.to", "primewire.tf", "openbittorrent.com", "opentrackr.org",
];
/** Encrypted DNS: a phone using these never asks the router, so nothing here would reach it. */
const HIDDEN_DNS = ["dns.google", "cloudflare-dns.com", "one.one.one.one", "dns.quad9.net", "doh.opendns.com", "dns.nextdns.io", "dns.adguard-dns.com", "doh.cleanbrowsing.org", "dns.mullvad.net"];
/** Asked by Firefox and Apple before they switch to their own; "does not exist" keeps them on the network's DNS. */
const ASK_FIRST = ["use-application-dns.net", "mask.icloud.com", "mask-h2.icloud.com"];
/** The Telegram app connects by number, not by name (core.telegram.org/resources/cidr.txt). */
const TELEGRAM_SITES = ["telegram.org", "t.me", "telegram.me"];
const TELEGRAM_NETS = ["91.108.4.0/22", "91.108.8.0/22", "91.108.12.0/22", "91.108.16.0/22", "91.108.20.0/22", "91.108.56.0/22", "91.105.192.0/23", "149.154.160.0/20", "185.76.151.0/24"];
const blocksTelegram = (domains: string[]) => domains.some((d) => TELEGRAM_SITES.includes(d));

/** "https://www.Example.com/page" -> "example.com"; null when it is not a website address. */
export function cleanDomain(raw: unknown): string | null {
  let d = String(raw ?? "").trim().toLowerCase();
  d = d.replace(/^[a-z]+:\/\//, "").replace(/[/?#:].*$/, "").replace(/^\*\./, "").replace(/^www\./, "").replace(/\.$/, "");
  if (d.length > 200) return null;
  return /^(?!-)[a-z0-9-]{1,63}(\.(?!-)[a-z0-9-]{1,63})+$/.test(d) && /[a-z]/.test(d.split(".").pop() ?? "") ? d : null;
}

type Saved = Partial<SiteBlockSettings> & { routers?: Record<string, Partial<SiteBlockSettings>> };

/** What the business chose for this router. One it has not set yet follows the older list that covered every router. */
export function blockSettings(routerIp: string): SiteBlockSettings {
  const saved = getState("siteBlocking")?.value as Saved | undefined;
  return tidy(saved?.routers && Object.hasOwn(saved.routers, routerIp) ? saved.routers[routerIp] : saved);
}

/** The business's routers that take a list: MikroTik ones. Other gateways and virtual ones do not. */
export function blockableRouters() {
  const rows = getState("routers")?.value;
  return (Array.isArray(rows) ? (rows as { ip?: string; name?: string; siteId?: string | null; vendor?: string }[]) : [])
    .filter((r) => !!r?.ip && r.vendor !== "Cloud" && !isLoginGateway(r))
    .map((r) => ({ ip: String(r.ip), name: String(r.name ?? r.ip), siteId: r.siteId ?? null }));
}

/** Save one router. The first save gives every other router its own copy of the older shared list, so none changes. */
export function saveBlockSettings(routerIp: string, next: SiteBlockSettings, by: string) {
  const saved = (getState("siteBlocking")?.value ?? {}) as Saved;
  const routers = { ...(saved.routers ?? {}) };
  const old = tidy(saved);
  if (old.adult || old.protect || old.domains.length) for (const r of blockableRouters()) if (!Object.hasOwn(routers, r.ip)) routers[r.ip] = old;
  setState("siteBlocking", { routers: { ...routers, [routerIp]: next } }, by);
}

function tidy(v: Partial<SiteBlockSettings> | undefined): SiteBlockSettings {
  const domains = [...new Set((Array.isArray(v?.domains) ? v.domains : []).map(cleanDomain).filter((d): d is string => !!d))].slice(0, SITE_BLOCK_MAX);
  return { adult: v?.adult === true, protect: v?.protect === true, domains };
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
function effective(tenantId: string | null, routerIp: string): SiteBlockSettings {
  const s = blockSettings(routerIp);
  if (!tenantId || !siteBlockAccess(tenantId).active) return { adult: false, protect: false, domains: [] };
  return { ...s, adult: s.adult || s.protect };
}

/** Marker for the current lists; "" = nothing blocked (a router that never blocked anything has "" too). */
export function blockHash(tenantId: string | null, routerIp: string): string {
  const e = effective(tenantId, routerIp);
  if (!e.adult && e.domains.length === 0) return "";
  return crypto.createHash("sha1").update(JSON.stringify({ adult: e.adult, domains: e.domains, ...(e.protect ? { protect: PROTECT_VERSION } : {}), ...(blocksTelegram(e.domains) ? { telegram: 1 } : {}) })).digest("hex").slice(0, 12);
}

const esc = (v: string) => v.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\$/g, "\\$");

/** The RouterOS file a router imports to bring its blocking up to date (removes the old lists first). */
export function blockScript(tenantId: string | null, routerIp: string): string {
  const e = effective(tenantId, routerIp);
  const hash = blockHash(tenantId, routerIp);
  const on = e.adult || e.domains.length > 0;
  const lines = [
    `:global hpBlockIf "hotspotpro-bridge"`,
    `:global hpBlockIf; :do { :set hpBlockIf [/ip hotspot get [find where name=hotspotpro] interface] } on-error={ }`,
    `:do { /ip dns static remove [find where comment="${TAG}"] } on-error={ }`,
    `:do { /ip firewall filter remove [find where comment="${TAG}"] } on-error={ }`,
    `:do { /ip firewall nat remove [find where comment="${TAG} DNS"] } on-error={ }`,
    `:do { /ip firewall address-list remove [find where comment="${TAG}"] } on-error={ }`,
  ];
  if (on) {
    // Customers' phones ask the router, whatever DNS they have set.
    for (const proto of ["udp", "tcp"]) {
      lines.push(`:global hpBlockIf; :do { /ip firewall nat add chain=dstnat in-interface=$hpBlockIf protocol=${proto} dst-port=53 action=redirect to-ports=53 comment="${TAG} DNS" } on-error={ }`);
    }
  }
  // Above every other forward rule, so an "accept established" rule cannot let it through first.
  const forward = (rule: string) => {
    const add = `/ip firewall filter add chain=forward in-interface=$hpBlockIf ${rule} comment="${TAG}"`;
    lines.push(`:global hpBlockIf; :do { ${add} place-before=0 } on-error={ :do { ${add} } on-error={ } }`);
  };
  const RESET = "action=reject reject-with=tcp-reset";
  const nothing = (d: string) => lines.push(`:do { /ip dns static add name="${esc(d)}" address=0.0.0.0 match-subdomain=yes ttl=5m comment="${TAG}" } on-error={ :do { /ip dns static add name="${esc(d)}" address=0.0.0.0 ttl=5m comment="${TAG}" } on-error={ } }`);
  if (e.protect) {
    lines.push(`:do { /ip dns static add regexp="(${PIRACY_WORDS.join("|")})" address=0.0.0.0 ttl=5m comment="${TAG}" } on-error={ }`);
    for (const w of PIRACY_WORDS) forward(`protocol=tcp dst-port=443 tls-host="*${w}*" ${RESET}`);
    for (const d of PIRACY_SITES) nothing(d);
    for (const d of HIDDEN_DNS) { nothing(d); forward(`protocol=tcp dst-port=443 tls-host="${d}" ${RESET}`); }
    for (const d of ASK_FIRST) lines.push(`:do { /ip dns static add name="${d}" type=NXDOMAIN ttl=5m comment="${TAG}" } on-error={ }`);
    forward(`protocol=tcp dst-port=853 ${RESET}`);
    forward(`protocol=udp dst-port=853 action=drop`);
    // A torrent app gives itself away by how it looks for others. That phone then loses the ports torrents use for ten
    // minutes at a time; browsing, WhatsApp and other apps on their usual ports carry on.
    for (const proto of ["tcp", "udp"]) forward(`src-address-list=hp-torrent protocol=${proto} dst-port=6881-6999,10000-65535 action=drop`);
    for (const [proto, content] of [["udp", "d1:ad2:id20:"], ["udp", "BitTorrent protocol"], ["tcp", "BitTorrent protocol"], ["tcp", "info_hash="]]) {
      forward(`protocol=${proto} content="${content}" action=add-src-to-address-list address-list=hp-torrent address-list-timeout=10m`);
    }
  }
  if (blocksTelegram(e.domains)) {
    for (const net of TELEGRAM_NETS) lines.push(`:do { /ip firewall address-list add list=hp-telegram address=${net} comment="${TAG}" } on-error={ }`);
    forward("dst-address-list=hp-telegram action=drop");
  }
  for (const d of e.domains) {
    const re = `(^|\\\\.)${d.replace(/\./g, "\\\\.")}\\$`;
    lines.push(`:do { /ip dns static add name="${esc(d)}" address=0.0.0.0 match-subdomain=yes ttl=5m comment="${TAG}" } on-error={ :do { /ip dns static add regexp="${re}" address=0.0.0.0 ttl=5m comment="${TAG}" } on-error={ } }`);
    for (const host of [d, `*.${d}`]) {
      forward(`protocol=tcp dst-port=443 tls-host="${esc(host)}" ${RESET}`);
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
  lines.push(`:put "HotspotPro: site blocking ${on ? `updated (${e.domains.length} site(s)${e.adult ? ", adult filter on" : ""}${e.protect ? ", torrents and piracy blocked" : ""})` : "off"}."`);
  return lines.join("\n") + "\n";
}

/** The one check-in line: download the list only when the router's marker is out of date. */
export function blockCheckLine(tenantId: string | null, routerIp: string, origin: string, token: string): string {
  const hash = blockHash(tenantId, routerIp);
  const tls = origin.startsWith("https:") ? " check-certificate=no" : "";
  return `:do { :local m ""; :do { :set m [/system script get [find where name=${MARK}] source] } on-error={ }; :if ($m != "${hash}") do={ /tool fetch url="${origin}/api/provision/${token}/blocklist" dst-path=hotspotpro-block.rsc${tls}; :delay 1s; :local f "hotspotpro-block.rsc"; :if ([:len [/file find where name=("flash/" . $f)]] > 0) do={ :set f ("flash/" . $f) }; /import file-name=$f } } on-error={ :log warning "HotspotPro: site blocking update will try again" }`;
}
