// The public Hotspot Plan estimator: what a hotspot of a given type and size costs, worked out from
// the prices the super admin sets (Super admin → Website). Each invoice someone gets is saved with a
// number (EST-0001…) so the super admin can follow it up (Super admin → Hotspot plans).

import crypto from "node:crypto";
import { platformSettings, setPlatformSettings, type EstimateRecord, type PlanChoices, type PlanPrices, type PlanType } from "./store";
import { examplePlanPrices, siteView } from "./siteSettings";
import { LINK_KEY, LINK_TYPES, counts, customLines, packageLines, planCatalog, planPackages, publishedPackages, type Picks } from "./planPackages";
import { PLAN_VIDEO_PATH, supabaseEnabled } from "./supabaseRemote";
import { listProducts } from "./shop";

/** Public: what the Hotspot Plan page needs (prices, kinds of hotspot, ready-made setups, items to pick). */
export function publicPlan() {
  const site = siteView();
  if (!site.nav.plan) return { open: false as const };
  return {
    open: true as const,
    prices: site.planPrices,
    types: site.planTypes,
    // Each with its starting price (at its own number of access points) for the cards.
    packages: publishedPackages(site.planPrices).map((k) => { const r = packageLines(k, k.aps, site.planPrices); return { ...k, from: r.total, notPriced: r.notPriced }; }),
    // Nobody has set the prices yet: the pages say they are examples.
    examplePrices: examplePlanPrices(),
    catalog: planCatalog(site.planPrices),
    subscriptions: site.planSubs,
    // Phones can send short videos of the place (needs the file store).
    videoUpload: supabaseEnabled(),
  };
}

const DAY = 24 * 60 * 60 * 1000;
const MAX_ESTIMATES = 20000;
const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/**
 * The equipment and work for `users` people spread over `distance` metres (0 = one building) on a
 * hotspot of this type. Same sums as the public page (frontend/app/hotspot-plan/HotspotPlan.tsx):
 *   - access points: enough for the users (usersPerAp each) and to cover the distance, whichever is
 *     more: outdoors one every outdoorReachMeters (300 m), indoors one every apReachMeters;
 *   - outdoors, from 2 access points each one gets a link device (point-to-point by default);
 *   - a 30 m cable run (cableMetersPerAp) for each access point and link device, a PoE adapter and
 *     patchPerAp short cables for each access point; PoE switches only above 4 access points.
 */
export const DEFAULT_CHOICES: PlanChoices = { place: "indoor", internet: "have", starlink: "auto", power: "stable" };

/** The visitor's answers, tidied (anything unknown falls back to the default). */
/** A phone's location: degrees rounded to about a metre. */
function readGps(v: unknown): PlanChoices["gps"] {
  const g = (v ?? {}) as { lat?: unknown; lng?: unknown; accuracy?: unknown };
  if (typeof g.lat !== "number" || typeof g.lng !== "number" || !(Math.abs(g.lat) <= 90 && Math.abs(g.lng) <= 180)) return undefined;
  const r = (n: number) => Math.round(n * 1e5) / 1e5;
  return { lat: r(g.lat), lng: r(g.lng), accuracy: typeof g.accuracy === "number" && g.accuracy >= 0 ? Math.min(100000, Math.round(g.accuracy)) : undefined };
}

export function readChoices(v: unknown): PlanChoices {
  const r = (v ?? {}) as Record<string, unknown>;
  const pick = <T extends string>(x: unknown, ok: readonly T[], d: T) => (ok.includes(x as T) ? (x as T) : d);
  const whole = (x: unknown, max: number) => {
    const n = Math.round(Number(x));
    return n >= 1 && n <= max ? n : undefined;
  };
  const shopId = (x: unknown) => (typeof x === "string" && /^sp_[a-z0-9_-]{1,40}$/.test(x) ? x : undefined);
  const when = pick(r.when, ["now", "month", "later", "checking", ""] as const, "");
  return {
    place: pick(r.place, ["indoor", "outdoor", "both"] as const, DEFAULT_CHOICES.place),
    internet: pick(r.internet, ["want", "have"] as const, DEFAULT_CHOICES.internet),
    starlink: pick(r.starlink, ["mini", "standard", "auto"] as const, DEFAULT_CHOICES.starlink),
    power: pick(r.power, ["stable", "cuts"] as const, DEFAULT_CHOICES.power),
    buildings: whole(r.buildings, 500),
    floors: whole(r.floors, 100),
    apProductId: shopId(r.apProductId),
    routerProductId: shopId(r.routerProductId),
    poles: r.poles === true || undefined,
    when: when || undefined,
    budget: whole(r.budget, 100_000_000),
    notes: typeof r.notes === "string" && r.notes.trim() ? r.notes.trim().slice(0, 1000) : undefined,
    landmark: typeof r.landmark === "string" && r.landmark.trim() ? r.landmark.trim().slice(0, 160) : undefined,
    gps: readGps(r.gps),
    linkType: LINK_TYPES.find((t) => t === r.linkType),
    subscriptionId: typeof r.subscriptionId === "string" && /^sub_[a-z0-9]{1,20}$/.test(r.subscriptionId) ? r.subscriptionId : undefined,
    indoorInfo: typeof r.indoorInfo === "string" && r.indoorInfo.trim() ? r.indoorInfo.trim().slice(0, 1000) : undefined,
    videos: Array.isArray(r.videos) ? [...new Set(r.videos.filter((x): x is string => typeof x === "string" && PLAN_VIDEO_PATH.test(x)))].slice(0, 3) : undefined,
    videoLink: typeof r.videoLink === "string" && /^https:\/\/[^\s"'<>]{4,300}$/.test(r.videoLink.trim()) ? r.videoLink.trim() : undefined,
  };
}

/**
 * On top of the sums below, the answers on "Work it out for me":
 *   - Outdoors: outdoor access points; Both: half of them outdoor (rounded up), half indoor;
 *   - I want Starlink: Starlink Mini or Standard (Choose for me: Mini up to starlinkMiniMaxUsers users);
 *   - Frequent power cuts: one power backup for each switch location;
 *   - indoors, at least one access point per floor of each building (buildings × floors);
 *   - a chosen Shop access point or router replaces our usual one (its name and price);
 *   - poles or mounts for each outdoor access point when asked for; transport once.
 */
export function estimateLines(type: PlanType, users: number, p: PlanPrices, distance = 0, choices: PlanChoices = DEFAULT_CHOICES) {
  const d = Math.max(0, Math.round(distance) || 0);
  const outside = choices.place !== "indoor";
  // One outdoor access point covers about outdoorReachMeters (300 m); indoors walls stop it sooner.
  const reach = outside ? Math.max(10, p.outdoorReachMeters || 300) : Math.max(5, p.apReachMeters || 50);
  const indoorSpots = choices.place !== "outdoor" && choices.buildings ? choices.buildings * (choices.floors ?? 1) : 1;
  const aps = Math.max(1, Math.ceil(users / type.usersPerAp), d > 0 ? Math.ceil(d / reach) : 1, indoorSpots);
  const outdoor = choices.place === "outdoor" ? aps : choices.place === "both" ? Math.ceil(aps / 2) : 0;
  const n = counts(aps, p);
  // Outdoors, from 2 access points each gets a link device; indoors they are cabled (links only past the longest cable).
  const maxCable = Math.max(10, p.maxCableMeters || 100);
  const links = outside ? (outdoor >= 2 ? outdoor : 0) : d > maxCable ? 2 * Math.ceil(Math.ceil((aps * (d - maxCable)) / d) / Math.max(1, p.apsPerSwitch)) : 0;
  const runs = aps + links;
  const run = Math.max(1, p.cableMetersPerAp);
  const starlink = choices.internet !== "want" ? null
    : choices.starlink === "mini" || (choices.starlink === "auto" && users <= p.starlinkMiniMaxUsers)
      ? { item: "Starlink Mini kit with mount", price: p.starlinkMini }
      : { item: "Starlink Standard kit with mount", price: p.starlinkStandard };
  const sub = starlink && choices.subscriptionId ? siteView().planSubs.find((x) => x.id === choices.subscriptionId) : undefined;
  const shown = (id?: string) => (id ? listProducts().find((x) => x.id === id && x.show && !x.starter && x.available) : undefined);
  const apPick = shown(choices.apProductId);
  const routerPick = shown(choices.routerProductId);
  const catalog = planCatalog(p, true);
  const linkItem = catalog.find((c) => c.key === LINK_KEY[choices.linkType ?? "p2p"]) ?? catalog.find((c) => c.key === LINK_KEY.p2p)!;
  const rows = [
    ...(starlink ? [{ item: starlink.item, qty: 1, unit: "piece", price: starlink.price }] : []),
    ...(sub ? [{ item: sub.name, qty: 1, unit: "month", price: sub.price }] : []),
    { item: routerPick?.name ?? "MikroTik router", qty: 1, unit: "piece", price: routerPick?.priceNow ?? p.router },
    ...(apPick
      ? [{ item: apPick.name, qty: aps, unit: "piece", price: apPick.priceNow }]
      : [
          { item: "Wi-Fi access point", qty: aps - outdoor, unit: "piece", price: p.accessPoint },
          { item: "Outdoor Wi-Fi access point", qty: outdoor, unit: "piece", price: p.outdoorAccessPoint || p.accessPoint },
        ]),
    { item: "Pole or mount for an outdoor access point", qty: choices.poles ? outdoor : 0, unit: "piece", price: p.polePerAp },
    { item: "PoE adapter", qty: aps, unit: "piece", price: p.poe },
    { item: "PoE switch", qty: n.switch, unit: "piece", price: p.poeSwitch },
    { item: linkItem.name, qty: links, unit: "piece", price: linkItem.price },
    { item: `Network cable (${run} m)`, qty: runs, unit: "piece", price: Math.round(p.cablePerMeter * run * 100) / 100 },
    { item: "Short network cable (2-3 m)", qty: aps * Math.max(0, p.patchPerAp), unit: "piece", price: p.patchCable },
    { item: "Installation (per access point)", qty: aps, unit: "point", price: p.installPerAp },
    { item: "Power backup (UPS)", qty: choices.power === "cuts" ? Math.max(1, n.switch) : 0, unit: "piece", price: p.powerBackup },
    { item: "Setup and HotspotPro configuration", qty: 1, unit: "job", price: p.setupFee },
    { item: "Transport to the site", qty: 1, unit: "job", price: p.transport },
  ].filter((r) => r.qty > 0 && r.price > 0);
  const lines = rows.map((r) => ({ ...r, total: Math.round(r.qty * r.price * 100) / 100 }));
  const notPriced = [...(starlink && !(starlink.price > 0) ? [starlink.item] : []), ...(links > 0 && !(linkItem.price > 0) ? [linkItem.name] : [])];
  return {
    aps,
    summary: { aps, switches: n.switch, cableMeters: runs * run, links },
    notPriced,
    lines,
    total: Math.round(lines.reduce((sum, l) => sum + l.total, 0) * 100) / 100,
  };
}

export function createEstimate(input: Record<string, unknown>) {
  const site = siteView();
  if (!site.nav.plan) return { error: "Hotspot Plan is closed right now." };
  const mode = input.mode === "package" || input.mode === "custom" ? input.mode : "calculator";
  // What goes on the invoice, worked out here from the server's own prices.
  let made: Pick<EstimateRecord, "typeId" | "typeName" | "users" | "distance" | "choices" | "summary" | "lines" | "total" | "notPriced">;
  if (mode === "package") {
    const pkg = planPackages(site.planPrices).packages.find((p) => p.id === input.packageId && p.show !== false);
    if (!pkg) return { error: "Choose one of the ready-made setups." };
    const c = readChoices(input.choices);
    const picks: Picks = { apProductId: c.apProductId, routerProductId: c.routerProductId, linkType: c.linkType, subscriptionId: c.subscriptionId };
    const r = packageLines(pkg, Number(input.aps), site.planPrices, picks);
    if (!r.lines.length) return { error: "That setup has no priced items yet." };
    const kept = { ...picks, gps: c.gps, landmark: c.landmark, notes: c.notes, indoorInfo: c.indoorInfo, videos: c.videos, videoLink: c.videoLink };
    made = { typeId: `package:${pkg.id}`, typeName: pkg.name, users: 0, summary: r.summary, lines: r.lines, total: r.total, notPriced: r.notPriced, choices: { ...DEFAULT_CHOICES, ...kept } };
  } else if (mode === "custom") {
    const r = customLines(input.items, site.planPrices);
    if ("error" in r) return r;
    const c = readChoices(input.choices);
    made = { typeId: "custom", typeName: "Own selection", users: 0, lines: r.lines, total: r.total, choices: c.gps || c.landmark ? { ...DEFAULT_CHOICES, gps: c.gps, landmark: c.landmark } : undefined };
  } else {
    const type = site.planTypes.find((t) => t.id === input.typeId);
    if (!type) return { error: "Choose the kind of hotspot." };
    const users = Math.round(Number(input.users));
    if (!(users >= 1 && users <= 100000)) return { error: "Enter how many users will be on it." };
    const distance = input.distance === undefined || input.distance === "" ? 0 : Math.round(Number(input.distance));
    if (!(distance >= 0 && distance <= 50000)) return { error: "Enter the distance in metres (0 to 50,000)." };
    const choices = readChoices(input.choices);
    const r = estimateLines(type, users, site.planPrices, distance, choices);
    made = { typeId: type.id, typeName: type.name, users, distance, choices, summary: r.summary, lines: r.lines, total: r.total, notPriced: r.notPriced };
  }
  const name = text(input.name, 80);
  const phone = text(input.phone, 30).replace(/[^0-9+]/g, "");
  const email = text(input.email, 120).toLowerCase();
  const location = text(input.location, 120);
  const region = text(input.region, 60);
  if (!location) return { error: "Enter the town or area where the hotspot will be." };
  if (!region) return { error: "Enter the country and region or state." };
  if (!name) return { error: "Enter your name for the invoice." };
  if (!/^\+?\d{9,15}$/.test(phone)) return { error: "Enter a phone number we can reach you on." };
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "That email does not look right." };

  const settings = platformSettings();
  const list = settings.estimates ?? [];
  if (list.length >= MAX_ESTIMATES) return { error: "We can't make more invoices right now. Try again later." };
  const seq = (settings.estimateSeq ?? 0) + 1;
  const now = Date.now();
  const record: EstimateRecord = {
    id: `es_${crypto.randomBytes(5).toString("hex")}`,
    number: `EST-${String(seq).padStart(4, "0")}`,
    createdAt: new Date(now).toISOString(),
    validUntil: new Date(now + site.planPrices.validDays * DAY).toISOString(),
    name, phone, email: email || undefined, location, region,
    mode, ...made,
  };
  setPlatformSettings({ estimates: [...list, record], estimateSeq: seq });
  return { estimate: record };
}

export function listEstimates() {
  return [...(platformSettings().estimates ?? [])].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function removeEstimate(id: string) {
  const list = platformSettings().estimates ?? [];
  const next = list.filter((e) => e.id !== id);
  if (next.length === list.length) return false;
  setPlatformSettings({ estimates: next });
  return true;
}
