// The public Hotspot Plan estimator: what a hotspot of a given type and size costs, worked out from
// the prices the super admin sets (Super admin → Website). Each invoice someone gets is saved with a
// number (EST-0001…) so the super admin can follow it up (Super admin → Hotspot plans).

import crypto from "node:crypto";
import { platformSettings, setPlatformSettings, type EstimateRecord, type PlanChoices, type PlanPrices, type PlanType } from "./store";
import { siteView } from "./siteSettings";
import { customLines, packageLines, planCatalog, planPackages, publishedPackages } from "./planPackages";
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
    packages: publishedPackages(site.planPrices).map((k) => ({ ...k, from: packageLines(k, k.aps, site.planPrices).total })),
    catalog: planCatalog(site.planPrices),
  };
}

const DAY = 24 * 60 * 60 * 1000;
const MAX_ESTIMATES = 20000;
const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/**
 * The equipment and work for `users` people spread over `distance` metres (0 = one building) on a
 * hotspot of this type. Same sums as the public page (frontend/app/hotspot-plan/HotspotPlan.tsx):
 *   - access points: enough for the users (usersPerAp each) and enough to cover the distance (one
 *     every apReachMeters), whichever is more;
 *   - PoE switches: one for every apsPerSwitch access points;
 *   - cable: each access point's run is about half the distance (10 m at least, maxCableMeters at most);
 *     with no distance, cableMetersPerAp each;
 *   - wireless links: network cable only carries maxCableMeters (100 m), so the share of access points
 *     beyond it is reached by point-to-point links, one per group of apsPerSwitch.
 */
export const GHANA_REGIONS = [
  "Greater Accra", "Ashanti", "Central", "Eastern", "Western", "Western North", "Volta", "Oti",
  "Northern", "Savannah", "North East", "Upper East", "Upper West", "Bono", "Bono East", "Ahafo",
];
export const DEFAULT_CHOICES: PlanChoices = { place: "indoor", internet: "have", starlink: "auto", power: "stable" };

/** The visitor's answers, tidied (anything unknown falls back to the default). */
export function readChoices(v: unknown): PlanChoices {
  const r = (v ?? {}) as Record<string, unknown>;
  const pick = <T extends string>(x: unknown, ok: readonly T[], d: T) => (ok.includes(x as T) ? (x as T) : d);
  const whole = (x: unknown, max: number) => {
    const n = Math.round(Number(x));
    return n >= 1 && n <= max ? n : undefined;
  };
  const shopId = (x: unknown) => (typeof x === "string" && /^sp_[a-z0-9]{1,20}$/.test(x) ? x : undefined);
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
  const reach = Math.max(5, p.apReachMeters || 50);
  const maxCable = Math.max(10, p.maxCableMeters || 100);
  const perSwitch = Math.max(1, p.apsPerSwitch);
  const indoorSpots = choices.place !== "outdoor" && choices.buildings ? choices.buildings * (choices.floors ?? 1) : 1;
  const aps = Math.max(1, Math.ceil(users / type.usersPerAp), d > 0 ? Math.ceil(d / reach) : 1, indoorSpots);
  const switches = Math.ceil(aps / perSwitch);
  const runPerAp = d > 0 ? Math.min(maxCable, Math.max(10, Math.round(d / 2))) : p.cableMetersPerAp;
  const cable = aps * runPerAp;
  const farAps = d > maxCable ? Math.ceil((aps * (d - maxCable)) / d) : 0;
  const links = farAps ? Math.ceil(farAps / perSwitch) : 0;
  const outdoor = choices.place === "outdoor" ? aps : choices.place === "both" ? Math.ceil(aps / 2) : 0;
  const starlink = choices.internet !== "want" ? null
    : choices.starlink === "mini" || (choices.starlink === "auto" && users <= p.starlinkMiniMaxUsers)
      ? { item: "Starlink Mini kit with mount", price: p.starlinkMini }
      : { item: "Starlink Standard kit with mount", price: p.starlinkStandard };
  const shown = (id?: string) => (id ? listProducts().find((x) => x.id === id && x.show && (x.stock === null || x.stock > 0)) : undefined);
  const apPick = shown(choices.apProductId);
  const routerPick = shown(choices.routerProductId);
  const rows = [
    ...(starlink ? [{ item: starlink.item, qty: 1, unit: "piece", price: starlink.price }] : []),
    { item: routerPick?.name ?? "MikroTik router", qty: 1, unit: "piece", price: routerPick?.price ?? p.router },
    ...(apPick
      ? [{ item: apPick.name, qty: aps, unit: "piece", price: apPick.price }]
      : [
          { item: "Wi-Fi access point", qty: aps - outdoor, unit: "piece", price: p.accessPoint },
          { item: "Outdoor Wi-Fi access point", qty: outdoor, unit: "piece", price: p.outdoorAccessPoint || p.accessPoint },
        ]),
    { item: "Pole or mount for an outdoor access point", qty: choices.poles ? outdoor : 0, unit: "piece", price: p.polePerAp },
    { item: "PoE switch", qty: switches, unit: "piece", price: p.poeSwitch },
    { item: "Network cable", qty: cable, unit: "metre", price: p.cablePerMeter },
    { item: "Wireless point-to-point link (pair of radios)", qty: links, unit: "link", price: p.p2pLink },
    { item: "Installation (per access point)", qty: aps, unit: "point", price: p.installPerAp },
    { item: "Power backup (UPS)", qty: choices.power === "cuts" ? Math.max(1, switches) : 0, unit: "piece", price: p.powerBackup },
    { item: "Setup and HotspotPro configuration", qty: 1, unit: "job", price: p.setupFee },
    { item: "Transport to the site", qty: 1, unit: "job", price: p.transport },
  ].filter((r) => r.qty > 0 && r.price > 0);
  const lines = rows.map((r) => ({ ...r, total: Math.round(r.qty * r.price * 100) / 100 }));
  return {
    aps,
    summary: { aps, switches, cableMeters: cable, links },
    lines,
    total: Math.round(lines.reduce((sum, l) => sum + l.total, 0) * 100) / 100,
  };
}

export function createEstimate(input: Record<string, unknown>) {
  const site = siteView();
  if (!site.nav.plan) return { error: "Hotspot Plan is closed right now." };
  const mode = input.mode === "package" || input.mode === "custom" ? input.mode : "calculator";
  // What goes on the invoice, worked out here from the server's own prices.
  let made: Pick<EstimateRecord, "typeId" | "typeName" | "users" | "distance" | "choices" | "summary" | "lines" | "total">;
  if (mode === "package") {
    const pkg = planPackages(site.planPrices).packages.find((p) => p.id === input.packageId && p.show !== false);
    if (!pkg) return { error: "Choose one of the ready-made setups." };
    const r = packageLines(pkg, Number(input.aps), site.planPrices);
    if (!r.lines.length) return { error: "That setup has no priced items yet." };
    made = { typeId: `package:${pkg.id}`, typeName: pkg.name, users: 0, summary: r.summary, lines: r.lines, total: r.total };
  } else if (mode === "custom") {
    const r = customLines(input.items, site.planPrices);
    if ("error" in r) return r;
    made = { typeId: "custom", typeName: "Own selection", users: 0, lines: r.lines, total: r.total };
  } else {
    const type = site.planTypes.find((t) => t.id === input.typeId);
    if (!type) return { error: "Choose the kind of hotspot." };
    const users = Math.round(Number(input.users));
    if (!(users >= 1 && users <= 100000)) return { error: "Enter how many users will be on it." };
    const distance = input.distance === undefined || input.distance === "" ? 0 : Math.round(Number(input.distance));
    if (!(distance >= 0 && distance <= 50000)) return { error: "Enter the distance in metres (0 to 50,000)." };
    const choices = readChoices(input.choices);
    const r = estimateLines(type, users, site.planPrices, distance, choices);
    made = { typeId: type.id, typeName: type.name, users, distance, choices, summary: r.summary, lines: r.lines, total: r.total };
  }
  const name = text(input.name, 80);
  const phone = text(input.phone, 30).replace(/[^0-9+]/g, "");
  const email = text(input.email, 120).toLowerCase();
  const location = text(input.location, 120);
  const region = GHANA_REGIONS.find((r) => r === input.region);
  if (!location) return { error: "Enter the town or area where the hotspot will be." };
  if (!region) return { error: "Choose the region." };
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
