// Hotspot Plan: the items someone can put on an invoice (the plan catalog) and the ready-made setups.
//   - Catalog: the basic items priced under Super admin → Website → Hotspot Plan (router, access point,
//     PoE switch, cable per metre, wireless link) plus every item shown in the Shop.
//   - Setups: two home plans, a Mini plan, and the Standard plan with 1, 2, 3, 4 or more setups (each its own
//     Starlink, MikroTik and outdoor access point) by default; the super admin can change them (Super admin → Hotspot plans).
//   - The service charge (installation and configuration), poles and transport are never on the invoice: it
//     lists them as separate, to be agreed with the installer (SEPARATE).
// Prices always come from here on the server, never from what the visitor's page sends.

import crypto from "node:crypto";
import { platformSettings, setPlatformSettings, type PlanPackageRecord, type PlanPrices } from "./store";
import { listProducts, shopCurrency } from "./shop";
import { billingCurrency } from "./pricing";
import { DATA_IMAGE, MAX_DATA_IMAGE, siteView } from "./siteSettings";

/** What every invoice leaves out, with a note to ask the installer. */
export const SEPARATE = ["Service charge (installation and setup)", "Poles or mounts for the access points", "Transport to your place", "Any other extra work"];
/** Items setups could hold before those charges were taken off the invoice. */
const OFF_INVOICE = new Set(["base:install", "base:setup", "base:pole", "base:transport"]);

export const PLAN_TIERS = ["Home", "Mini", "Standard", "Pro", "Pro+"] as const;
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
  const work = "Equipment";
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
    { key: "base:powerBackup", name: "Power backup (UPS)", unit: "piece", price: p.powerBackup, category: work, base: true },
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

/** Where our basic items go among the Shop's categories on "Build my own setup", and whose make they are. */
const PART_OF: Record<string, [category: string, brand?: string]> = {
  "base:starlinkStandard": ["Starlink", "Starlink"], "base:starlinkMini": ["Starlink", "Starlink"], "base:router": ["Routers", "MikroTik"],
  "base:accessPoint": ["Access points"], "base:outdoorAccessPoint": ["Access points"], "base:poeSwitch": ["Switches"],
  "base:poe": ["Power & UPS"], "base:powerBackup": ["Power & UPS"], "base:cableRun": ["Cables & accessories"], "base:patchCable": ["Cables & accessories"], "base:cable": ["Cables & accessories"],
  "base:p2pLink": ["CPE & wireless bridges"], "base:p2mp": ["CPE & wireless bridges"], "base:sector": ["CPE & wireless bridges"], "base:omni": ["CPE & wireless bridges"],
};
export type PlanPart = Omit<CatalogItem, "base"> & { brand?: string };

/** Everything people can put in a setup of their own: our basic items and every Shop item on show, by make.
 *  An item without a price yet is there too, with price 0: it goes on the invoice as "on request". */
export function planParts(p: PlanPrices): PlanPart[] {
  const shop = new Map(listProducts().map((s) => [`shop:${s.id}`, s]));
  return planCatalog(p, true).flatMap(({ base, ...c }) => {
    if (base) return [{ ...c, category: PART_OF[c.key]?.[0] ?? "Starlink", brand: PART_OF[c.key]?.[1] }];
    const s = shop.get(c.key)!;
    // Poles are agreed with the installer (SEPARATE); sold-out items can't be asked for.
    if (!s.show || (!s.starter && !s.available) || /^pole\b/i.test(s.name)) return [];
    return [{ ...c, brand: s.brand || undefined }];
  });
}

/** Makes someone can build a whole hotspot from: the ones with both a router and an access point. */
export function setupMakes(p: PlanPrices): string[] {
  const has = new Map<string, Set<string>>();
  for (const c of planParts(p)) if (c.brand && c.key.startsWith("shop:")) has.set(c.brand, (has.get(c.brand) ?? new Set()).add(c.category));
  return [...has].filter(([, k]) => k.has("Routers") && k.has("Access points")).map(([b]) => b).sort((a, b) => a.localeCompare(b));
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
  // One subscription for each Starlink.
  const starlink = out.filter((r) => r.key === "base:starlinkStandard" || r.key === "base:starlinkMini").reduce((s, r) => s + r.qty, 0);
  const sub = picks.subscriptionId ? `sub:${picks.subscriptionId}` : "";
  if (starlink && sub && has(sub) && !out.some((r) => r.key === sub)) out.push({ key: sub, qty: starlink });
  return out;
}

/** The default plans. Home: one indoor access point. Mini: Starlink Mini and one outdoor access point.
 *  Standard: 1, 2, 3, 4 or more setups, each a full set of its own (Starlink Standard, MikroTik, outdoor access
 *  point), so nothing links one to another. */
function defaultPackages(p: PlanPrices): PlanPackageRecord[] {
  const reach = Math.max(10, p.outdoorReachMeters || 300);
  const far = `${reach.toLocaleString("en-GH")} m`;
  const lines = (kit: "Standard" | "Mini", ap: "accessPoint" | "outdoorAccessPoint"): PlanPackageRecord["lines"] => [
    { key: `base:starlink${kit}`, qty: 1, per: "ap" },
    { key: "base:router", qty: 1, per: "ap" },
    { key: `base:${ap}`, qty: 1, per: "ap" },
    { key: "base:poe", qty: 1, per: "ap" },
    { key: "base:cableRun", qty: 1, per: "ap" },
    { key: "base:patchCable", qty: Math.max(1, p.patchPerAp || 3), per: "ap" },
  ];
  const home = (kit: "Standard" | "Mini"): PlanPackageRecord => ({
    id: kit === "Mini" ? "pk_homemini" : "pk_homestd",
    name: kit === "Mini" ? "Home mini plan" : "Home standard plan",
    description: `For home use: 1 Starlink ${kit}, 1 MikroTik and 1 indoor access point.`,
    aps: 1, lines: lines(kit, "accessPoint"), tier: "Home", placeTypeId: "pt_home", show: true,
  });
  const standard = (n: number, more = false): PlanPackageRecord => ({
    id: more ? "pk_stdmore" : `pk_std${n}`,
    name: more ? "Standard plan · more setups" : `Standard plan · ${n} setup${n === 1 ? "" : "s"}`,
    description: more ? `${n} or more full sets: choose how many. Each has its own Starlink Standard, MikroTik and outdoor access point.`
      : `${n} Starlink Standard, ${n} MikroTik and ${n} outdoor access point${n === 1 ? "" : "s"}. ${n === 1 ? "Covers" : "Each set covers"} about ${far}.`,
    aps: n, chooseAps: more || undefined, lines: lines("Standard", "outdoorAccessPoint"), tier: "Standard", placeTypeId: "pt_estate", show: true,
  });
  return [
    home("Mini"), home("Standard"),
    { id: "pk_mini", name: "Mini plan", description: `1 Starlink Mini, 1 MikroTik and 1 outdoor access point. Covers about ${far}.`,
      aps: 1, lines: lines("Mini", "outdoorAccessPoint"), tier: "Mini", placeTypeId: "pt_estate", show: true },
    standard(1), standard(2), standard(3), standard(4), standard(5, true),
  ];
}

export function planPackages(p: PlanPrices) {
  const saved = platformSettings().planPackages;
  return { packages: saved?.map((k) => ({ ...k, lines: k.lines.filter((l) => !OFF_INVOICE.has(l.key)) })) ?? defaultPackages(p), isDefault: !saved };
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
function toLines(rows: Array<{ key: string; qty: number }>, catalog: Array<Omit<CatalogItem, "base">>, onRequest = false): Line[] {
  const byKey = new Map(catalog.map((c) => [c.key, c]));
  const merged = new Map<string, number>();
  for (const r of rows) {
    const item = byKey.get(r.key);
    if (!item || !(onRequest || item.price > 0) || !(r.qty > 0)) continue;
    merged.set(r.key, (merged.get(r.key) ?? 0) + r.qty);
  }
  return [...merged].map(([key, qty]) => {
    const item = byKey.get(key)!;
    return { item: item.name, qty, unit: item.unit, price: item.price, total: round(item.price * qty) };
  });
}

const summaryOf = (rows: Array<{ key: string; qty: number }>, aps: number, p: PlanPrices) => {
  const sum = (keys: string[]) => rows.filter((r) => keys.includes(r.key)).reduce((s, r) => s + r.qty, 0);
  return {
    aps, switches: sum(["base:poeSwitch"]),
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
  return { aps, lines, total: round(lines.reduce((s, l) => s + l.total, 0)), summary: summaryOf(rows, aps, p), notPriced: unpricedNeeds(rows, p) };
}

/** Items picked one by one. Ones without a price yet stay on the list at 0 ("on request"). */
export function customLines(items: unknown, p: PlanPrices): { lines: Line[]; total: number } | { error: string } {
  const list = Array.isArray(items) ? items.slice(0, 200) : [];
  const rows: Array<{ key: string; qty: number }> = [];
  for (const raw of list) {
    const r = (raw ?? {}) as { key?: unknown; qty?: unknown };
    const qty = Math.round(Number(r.qty));
    if (typeof r.key !== "string" || !(qty >= 1 && qty <= MAX_QTY)) return { error: "Each item needs a quantity from 1 up." };
    rows.push({ key: r.key, qty });
  }
  const lines = toLines(rows, planParts(p), true);
  if (!lines.length) return { error: "Pick at least one item for your setup." };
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
      if (OFF_INVOICE.has(key)) continue;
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
