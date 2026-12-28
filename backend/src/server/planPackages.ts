// Hotspot Plan: the items someone can put on an invoice (the plan catalog) and the ready-made setups.
//   - Catalog: the basic items priced under Super admin → Website → Hotspot Plan (router, access point,
//     PoE switch, cable per metre, wireless link, installation, setup) plus every item shown in the Shop.
//   - Setups: Starlink Standard and Starlink Mini with 1, 2, 3 or more outdoor access points (one every
//     300 m) by default, built from those prices; the super admin can change them (Super admin → Hotspot plans).
// Prices always come from here on the server, never from what the visitor's page sends.

import crypto from "node:crypto";
import { platformSettings, setPlatformSettings, type PlanPackageRecord, type PlanPrices } from "./store";
import { listProducts, shopCurrency } from "./shop";
import { billingCurrency } from "./pricing";
import { DATA_IMAGE, MAX_DATA_IMAGE, siteView } from "./siteSettings";

export const PLAN_TIERS = ["Mini", "Standard", "Pro", "Pro+"] as const;
const MAX_PHOTOS = 4;

export type CatalogItem = { key: string; name: string; unit: string; price: number; category: string; photoUrl?: string; base: boolean };
type Line = { item: string; qty: number; unit: string; price: number; total: number };

const MAX_PACKAGES = 200;
const MAX_LINES = 40;
const MAX_QTY = 100_000;
const round = (n: number) => Math.round(n * 100) / 100;
const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** Every item that can go on an invoice. includeHidden is for the super admin's setup editor. */
export function planCatalog(p: PlanPrices, includeHidden = false): CatalogItem[] {
  const work = "Equipment and work";
  const run = Math.max(1, p.cableMetersPerAp);
  const base: CatalogItem[] = [
    { key: "base:starlinkStandard", name: "Starlink Standard kit with mount", unit: "piece", price: p.starlinkStandard, category: "Starlink", base: true },
    { key: "base:starlinkMini", name: "Starlink Mini kit with mount", unit: "piece", price: p.starlinkMini, category: "Starlink", base: true },
    { key: "base:router", name: "MikroTik router", unit: "piece", price: p.router, category: work, base: true },
    { key: "base:accessPoint", name: "Wi-Fi access point", unit: "piece", price: p.accessPoint, category: work, base: true },
    { key: "base:outdoorAccessPoint", name: "Outdoor Wi-Fi access point", unit: "piece", price: p.outdoorAccessPoint || p.accessPoint, category: work, base: true },
    { key: "base:poe", name: "PoE adapter", unit: "piece", price: p.poe, category: work, base: true },
    { key: "base:poeSwitch", name: "PoE switch", unit: "piece", price: p.poeSwitch, category: work, base: true },
    { key: "base:cableRun", name: `Network cable (${run} m)`, unit: "piece", price: round(p.cablePerMeter * run), category: work, base: true },
    { key: "base:patchCable", name: "Short network cable (2-3 m)", unit: "piece", price: p.patchCable, category: work, base: true },
    { key: "base:cable", name: "Network cable", unit: "metre", price: p.cablePerMeter, category: work, base: true },
    { key: "base:p2pLink", name: "Point-to-point device", unit: "piece", price: p.p2pLink, category: "Link devices", base: true },
    { key: "base:p2mp", name: "Point-to-multipoint device", unit: "piece", price: p.p2mpDevice, category: "Link devices", base: true },
    { key: "base:sector", name: "Sector device (120°)", unit: "piece", price: p.sectorDevice, category: "Link devices", base: true },
    { key: "base:omni", name: "Omni device (360°)", unit: "piece", price: p.omniDevice, category: "Link devices", base: true },
    { key: "base:pole", name: "Pole or mount for an outdoor access point", unit: "piece", price: p.polePerAp, category: work, base: true },
    { key: "base:powerBackup", name: "Power backup (UPS)", unit: "piece", price: p.powerBackup, category: work, base: true },
    { key: "base:install", name: "Installation (per access point)", unit: "point", price: p.installPerAp, category: work, base: true },
    { key: "base:setup", name: "Setup and HotspotPro configuration", unit: "job", price: p.setupFee, category: work, base: true },
    { key: "base:transport", name: "Transport to the site", unit: "job", price: p.transport, category: work, base: true },
    ...siteView().planSubs.map((sub) => ({ key: `sub:${sub.id}`, name: sub.name, unit: "month", price: sub.price, category: "Starlink subscription", base: true })),
  ].filter((i) => includeHidden || i.price > 0);
  // Shop prices in another currency cannot be added up with these.
  const same = shopCurrency() === billingCurrency();
  const shop = listProducts()
    .filter((s) => includeHidden || same)
    .filter((s) => includeHidden || (s.show && !s.starter && s.available))
    .map((s) => ({ key: `shop:${s.id}`, name: s.name, unit: "piece", price: s.starter || !same ? 0 : s.priceNow, category: s.category, photoUrl: s.photoUrl || undefined, base: false }));
  return [...base, ...shop];
}

export const LINK_TYPES = ["p2p", "p2mp", "sector", "omni"] as const;
export type LinkType = (typeof LINK_TYPES)[number];
export const LINK_KEY: Record<LinkType, string> = { p2p: "base:p2pLink", p2mp: "base:p2mp", sector: "base:sector", omni: "base:omni" };

/** What the customer picked on top of a setup: their access point and router (Shop items), the link
 *  devices and a Starlink subscription. */
export type Picks = { apProductId?: string; routerProductId?: string; linkType?: LinkType; subscriptionId?: string };

/** How many of each "per": with 2 or more access points each one gets a link device; every access
 *  point and link device gets a cable run; a PoE switch only above 4 access points. */
export function counts(aps: number, p: PlanPrices) {
  const links = aps >= 2 ? aps : 0;
  const switches = aps > 4 ? Math.ceil(aps / Math.max(1, p.apsPerSwitch)) : 0;
  return { job: 1, ap: aps, switch: switches, link: links, run: aps + links };
}

/** Swaps in the customer's picks (only ones on sale) and adds the subscription when there is a Starlink. */
export function applyPicks(rows: Array<{ key: string; qty: number }>, picks: Picks, catalog: CatalogItem[]) {
  const has = (k: string) => catalog.some((c) => c.key === k && c.price > 0);
  const ap = picks.apProductId && has(`shop:${picks.apProductId}`) ? `shop:${picks.apProductId}` : "";
  const router = picks.routerProductId && has(`shop:${picks.routerProductId}`) ? `shop:${picks.routerProductId}` : "";
  const link = picks.linkType && has(LINK_KEY[picks.linkType]) ? LINK_KEY[picks.linkType] : "";
  const out = rows.map((r) => ({
    qty: r.qty,
    key: ap && (r.key === "base:accessPoint" || r.key === "base:outdoorAccessPoint") ? ap
      : router && r.key === "base:router" ? router
      : link && (Object.values(LINK_KEY) as string[]).includes(r.key) ? link
      : r.key,
  }));
  const starlink = out.some((r) => r.key === "base:starlinkStandard" || r.key === "base:starlinkMini");
  const sub = picks.subscriptionId ? `sub:${picks.subscriptionId}` : "";
  if (starlink && sub && has(sub) && !out.some((r) => r.key === sub)) out.push({ key: sub, qty: 1 });
  return out;
}

/** The default setups: Starlink Standard and Starlink Mini, each with 1, 2, 3 or more outdoor access
 *  points (one every outdoorReachMeters, 300 m), linked by point-to-point devices from 2 up. */
function defaultPackages(p: PlanPrices): PlanPackageRecord[] {
  const reach = Math.max(10, p.outdoorReachMeters || 300);
  const lines = (kit: "Standard" | "Mini"): PlanPackageRecord["lines"] => [
    { key: `base:starlink${kit}`, qty: 1, per: "job" },
    { key: "base:router", qty: 1, per: "job" },
    { key: "base:outdoorAccessPoint", qty: 1, per: "ap" },
    { key: "base:poe", qty: 1, per: "ap" },
    { key: "base:p2pLink", qty: 1, per: "link" },
    { key: "base:cableRun", qty: 1, per: "run" },
    { key: "base:patchCable", qty: Math.max(1, p.patchPerAp || 3), per: "ap" },
    { key: "base:poeSwitch", qty: 1, per: "switch" },
    { key: "base:install", qty: 1, per: "ap" },
    { key: "base:setup", qty: 1, per: "job" },
    { key: "base:transport", qty: 1, per: "job" },
  ];
  const tier = (aps: number, more: boolean) => (more ? "Pro+" : aps === 1 ? "Mini" : aps === 2 ? "Standard" : "Pro");
  const one = (kit: "Standard" | "Mini", aps: number, more = false): PlanPackageRecord => ({
    id: `pk_${kit === "Mini" ? "m" : ""}${more ? "more" : `${aps}ap`}`,
    name: `Starlink ${kit} · ${more ? "more than 3 access points" : `${aps} access point${aps === 1 ? "" : "s"}`}`,
    description: more
      ? `More than ${(reach * 3).toLocaleString("en-GH")} m: choose how many access points.`
      : aps === 1 ? `One outdoor access point covers about ${reach.toLocaleString("en-GH")} m.`
      : `${aps} access points linked by point-to-point devices, about ${(reach * aps).toLocaleString("en-GH")} m.`,
    aps: more ? 4 : aps, chooseAps: more || undefined, lines: lines(kit),
    tier: tier(aps, more), placeTypeId: "pt_estate", show: true,
  });
  return (["Standard", "Mini"] as const).flatMap((kit) => [one(kit, 1), one(kit, 2), one(kit, 3), one(kit, 4, true)]);
}

export function planPackages(p: PlanPrices) {
  const saved = platformSettings().planPackages;
  return { packages: saved ?? defaultPackages(p), isDefault: !saved };
}

/** A setup as pages see it: photos as addresses (/api/plan/image), not the pictures themselves. */
export function packageView(pkg: PlanPackageRecord) {
  return {
    ...pkg,
    show: pkg.show !== false,
    photos: (pkg.photos ?? []).map((ph, i) => `/api/plan/image?id=${encodeURIComponent(pkg.id)}&i=${i}&v=${ph.length}`),
  };
}

/** Published setups only, for the Hotspot Plan page and the landing page. */
export function publishedPackages(p: PlanPrices) {
  return planPackages(p).packages.filter((k) => k.show !== false).map(packageView);
}

export function packagePhoto(id: string, i: number): string | null {
  const pkg = (platformSettings().planPackages ?? []).find((k) => k.id === id);
  const ph = pkg?.photos?.[i];
  return ph && DATA_IMAGE.test(ph) ? ph : null;
}

/** A YouTube link, or a direct https video file. */
function videoUrl(v: unknown): string | undefined | { error: string } {
  const raw = typeof v === "string" ? v.trim() : "";
  if (!raw) return undefined;
  if (raw.length > 300 || !/^https:\/\/[^\s"'<>]+$/.test(raw)) return { error: "The video must be a YouTube link or an https link to a video file." };
  return raw;
}

/** Turns chosen catalog items into invoice lines (same key twice adds up; unknown or unpriced keys are left out). */
function toLines(rows: Array<{ key: string; qty: number }>, catalog: CatalogItem[]): Line[] {
  const byKey = new Map(catalog.map((c) => [c.key, c]));
  const merged = new Map<string, number>();
  for (const r of rows) {
    const item = byKey.get(r.key);
    if (!item || !(item.price > 0) || !(r.qty > 0)) continue;
    merged.set(r.key, (merged.get(r.key) ?? 0) + r.qty);
  }
  return [...merged].map(([key, qty]) => {
    const item = byKey.get(key)!;
    return { item: item.name, qty, unit: item.unit, price: item.price, total: round(item.price * qty) };
  });
}

const summaryOf = (rows: Array<{ key: string; qty: number }>, aps: number, switches: number, p: PlanPrices) => {
  const sum = (keys: string[]) => rows.filter((r) => keys.includes(r.key)).reduce((s, r) => s + r.qty, 0);
  return {
    aps, switches,
    cableMeters: sum(["base:cable"]) + sum(["base:cableRun"]) * Math.max(1, p.cableMetersPerAp),
    links: sum(Object.values(LINK_KEY)),
  };
};

/** What a setup needs that has no price yet (the Starlink kit, link devices): named, so the total is not taken for everything. */
export function unpricedNeeds(rows: Array<{ key: string; qty: number }>, p: PlanPrices): string[] {
  const needs = new Set<string>(["base:starlinkStandard", "base:starlinkMini", ...Object.values(LINK_KEY)]);
  const all = planCatalog(p, true);
  return [...new Set(rows.filter((r) => r.qty > 0 && needs.has(r.key)).flatMap((r) => { const c = all.find((x) => x.key === r.key); return c && !(c.price > 0) ? [c.name] : []; }))];
}

/** A ready-made setup worked out for `aps` access points, with the customer's picks. */
export function packageLines(pkg: PlanPackageRecord, apsWanted: number, p: PlanPrices, picks: Picks = {}) {
  const aps = pkg.chooseAps ? Math.max(pkg.aps, Math.min(500, Math.round(apsWanted) || pkg.aps)) : pkg.aps;
  const n = counts(aps, p);
  const catalog = planCatalog(p);
  const rows = applyPicks(pkg.lines.map((l) => ({ key: l.key, qty: l.qty * (n[l.per] ?? 1) })), picks, catalog);
  const lines = toLines(rows, catalog);
  return { aps, lines, total: round(lines.reduce((s, l) => s + l.total, 0)), summary: summaryOf(rows, aps, n.switch, p), notPriced: unpricedNeeds(rows, p) };
}

/** Items picked one by one. */
export function customLines(items: unknown, p: PlanPrices): { lines: Line[]; total: number } | { error: string } {
  const list = Array.isArray(items) ? items.slice(0, 200) : [];
  const rows: Array<{ key: string; qty: number }> = [];
  for (const raw of list) {
    const r = (raw ?? {}) as { key?: unknown; qty?: unknown };
    const qty = Math.round(Number(r.qty));
    if (typeof r.key !== "string" || !(qty >= 1 && qty <= MAX_QTY)) return { error: "Each item needs a quantity from 1 up." };
    rows.push({ key: r.key, qty });
  }
  const lines = toLines(rows, planCatalog(p));
  if (!lines.length) return { error: "Tick at least one item for your invoice." };
  return { lines, total: round(lines.reduce((s, l) => s + l.total, 0)) };
}

/** Super admin: save the setups (checked and tidied), or null to go back to the defaults. */
export function savePackages(input: unknown, p: PlanPrices): { packages: PlanPackageRecord[] } | { error: string } {
  if (input === null) {
    setPlatformSettings({ planPackages: undefined });
    return { packages: defaultPackages(p) };
  }
  if (!Array.isArray(input)) return { error: "Send the list of setups." };
  if (input.length > MAX_PACKAGES) return { error: `At most ${MAX_PACKAGES} setups.` };
  const keys = new Set(planCatalog(p, true).map((c) => c.key));
  const before = platformSettings().planPackages ?? [];
  const out: PlanPackageRecord[] = [];
  for (const raw of input) {
    const r = (raw ?? {}) as Record<string, unknown>;
    const name = text(r.name, 80);
    if (!name) return { error: "Every setup needs a name." };
    const aps = Math.round(Number(r.aps));
    if (!(aps >= 1 && aps <= 500)) return { error: `"${name}": access points must be 1 to 500.` };
    const rawLines = Array.isArray(r.lines) ? r.lines : [];
    if (rawLines.length > MAX_LINES) return { error: `"${name}": at most ${MAX_LINES} items.` };
    const lines: PlanPackageRecord["lines"] = [];
    for (const l of rawLines) {
      const line = (l ?? {}) as Record<string, unknown>;
      const key = String(line.key ?? "");
      if (!keys.has(key)) return { error: `"${name}": one of the items no longer exists. Choose another.` };
      const qty = Number(line.qty);
      if (!(qty > 0 && qty <= MAX_QTY)) return { error: `"${name}": every item needs a quantity above 0.` };
      const per = (["ap", "switch", "link", "run"] as const).find((x) => x === line.per) ?? "job";
      lines.push({ key, qty: Math.round(qty * 100) / 100, per });
    }
    if (!lines.length) return { error: `"${name}": add at least one item.` };
    const id = typeof r.id === "string" && /^pk_[a-z0-9]{1,20}$/.test(r.id) ? r.id : `pk_${crypto.randomBytes(4).toString("hex")}`;
    // Photos: new uploads come as data URLs; ones already saved come back as their /api/plan/image address.
    const rawPhotos = Array.isArray(r.photos) ? r.photos.slice(0, MAX_PHOTOS + 1) : [];
    if (rawPhotos.length > MAX_PHOTOS) return { error: `"${name}": at most ${MAX_PHOTOS} photos.` };
    const photos: string[] = [];
    for (const ph of rawPhotos) {
      if (typeof ph !== "string") continue;
      if (DATA_IMAGE.test(ph)) {
        if (ph.length > MAX_DATA_IMAGE) return { error: `"${name}": a photo is too big. Use a smaller picture.` };
        photos.push(ph);
        continue;
      }
      const m = /^\/api\/plan\/image\?id=([^&]+)&i=(\d+)/.exec(ph);
      const old = m ? before.find((k) => k.id === decodeURIComponent(m[1]!))?.photos?.[Number(m[2])] : undefined;
      if (old) photos.push(old);
    }
    const video = videoUrl(r.videoUrl);
    if (video && typeof video === "object") return { error: `"${name}": ${video.error}` };
    const users = r.users === "" || r.users === undefined || r.users === null ? undefined : Math.round(Number(r.users));
    if (users !== undefined && !(users >= 1 && users <= 100000)) return { error: `"${name}": users must be 1 to 100,000, or empty.` };
    out.push({
      id, name, description: text(r.description, 200), aps, chooseAps: r.chooseAps ? true : undefined, lines,
      tier: PLAN_TIERS.includes(r.tier as (typeof PLAN_TIERS)[number]) ? String(r.tier) : undefined,
      placeTypeId: typeof r.placeTypeId === "string" && /^[a-z0-9_]{1,30}$/.test(r.placeTypeId) ? r.placeTypeId : undefined,
      users,
      details: text(r.details, 3000) || undefined,
      photos: photos.length ? photos : undefined,
      videoUrl: video || undefined,
      show: r.show === false ? false : undefined,
    });
  }
  if (new Set(out.map((o) => o.id)).size !== out.length) return { error: "Two setups have the same id." };
  setPlatformSettings({ planPackages: out });
  return { packages: out };
}
