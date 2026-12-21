// Hotspot Plan: the items someone can put on an invoice (the plan catalog) and the ready-made setups.
//   - Catalog: the basic items priced under Super admin → Website → Hotspot Plan (router, access point,
//     PoE switch, cable per metre, wireless link, installation, setup) plus every item shown in the Shop.
//   - Setups: "Community standard · 1 / 2 / 3 / more than 3 access points" by default, built from those
//     prices; the super admin can change them or add others (Super admin → Hotspot plans).
// Prices always come from here on the server, never from what the visitor's page sends.

import crypto from "node:crypto";
import { platformSettings, setPlatformSettings, type PlanPackageRecord, type PlanPrices } from "./store";
import { listProducts } from "./shop";

export type CatalogItem = { key: string; name: string; unit: string; price: number; category: string; photoUrl?: string; base: boolean };
type Line = { item: string; qty: number; unit: string; price: number; total: number };

const MAX_PACKAGES = 20;
const MAX_LINES = 40;
const MAX_QTY = 100_000;
const round = (n: number) => Math.round(n * 100) / 100;
const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** Every item that can go on an invoice. includeHidden is for the super admin's setup editor. */
export function planCatalog(p: PlanPrices, includeHidden = false): CatalogItem[] {
  const base: CatalogItem[] = [
    { key: "base:router", name: "MikroTik router", unit: "piece", price: p.router, category: "Equipment and work", base: true },
    { key: "base:accessPoint", name: "Wi-Fi access point", unit: "piece", price: p.accessPoint, category: "Equipment and work", base: true },
    { key: "base:poeSwitch", name: "PoE switch", unit: "piece", price: p.poeSwitch, category: "Equipment and work", base: true },
    { key: "base:cable", name: "Network cable", unit: "metre", price: p.cablePerMeter, category: "Equipment and work", base: true },
    { key: "base:p2pLink", name: "Wireless point-to-point link (pair of radios)", unit: "link", price: p.p2pLink, category: "Equipment and work", base: true },
    { key: "base:install", name: "Installation (per access point)", unit: "point", price: p.installPerAp, category: "Equipment and work", base: true },
    { key: "base:setup", name: "Setup and HotspotPro configuration", unit: "job", price: p.setupFee, category: "Equipment and work", base: true },
  ].filter((i) => includeHidden || i.price > 0);
  const shop = listProducts()
    .filter((s) => includeHidden || (s.show && (s.stock === null || s.stock > 0)))
    .map((s) => ({ key: `shop:${s.id}`, name: s.name, unit: "piece", price: s.price, category: s.category, photoUrl: s.photoUrl || undefined, base: false }));
  return [...base, ...shop];
}

/** The default setups, built from today's prices (so the cable follows "cable metres per access point"). */
function defaultPackages(p: PlanPrices): PlanPackageRecord[] {
  const lines: PlanPackageRecord["lines"] = [
    { key: "base:router", qty: 1, per: "job" },
    { key: "base:accessPoint", qty: 1, per: "ap" },
    { key: "base:poeSwitch", qty: 1, per: "switch" },
    { key: "base:cable", qty: Math.max(1, p.cableMetersPerAp), per: "ap" },
    { key: "base:install", qty: 1, per: "ap" },
    { key: "base:setup", qty: 1, per: "job" },
  ];
  const one = (aps: number, more = false): PlanPackageRecord => ({
    id: more ? "pk_more" : `pk_${aps}ap`,
    name: more ? "Community standard · more than 3 access points" : `Community standard · ${aps} access point${aps === 1 ? "" : "s"}`,
    description: more
      ? "For a bigger area: choose how many access points you need."
      : aps === 1 ? "One access point: a shop, a compound or a small area." : `${aps} access points to cover a wider area.`,
    aps: more ? 4 : aps, chooseAps: more || undefined, lines,
  });
  return [one(1), one(2), one(3), one(4, true)];
}

export function planPackages(p: PlanPrices) {
  const saved = platformSettings().planPackages;
  return { packages: saved ?? defaultPackages(p), isDefault: !saved };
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

const summaryOf = (rows: Array<{ key: string; qty: number }>, aps: number, switches: number) => ({
  aps, switches,
  cableMeters: rows.filter((r) => r.key === "base:cable").reduce((s, r) => s + r.qty, 0),
  links: rows.filter((r) => r.key === "base:p2pLink").reduce((s, r) => s + r.qty, 0),
});

/** A ready-made setup worked out for `aps` access points. */
export function packageLines(pkg: PlanPackageRecord, apsWanted: number, p: PlanPrices) {
  const aps = pkg.chooseAps ? Math.max(pkg.aps, Math.min(500, Math.round(apsWanted) || pkg.aps)) : pkg.aps;
  const switches = Math.ceil(aps / Math.max(1, p.apsPerSwitch));
  const rows = pkg.lines.map((l) => ({ key: l.key, qty: l.qty * (l.per === "ap" ? aps : l.per === "switch" ? switches : 1) }));
  const lines = toLines(rows, planCatalog(p));
  return { aps, lines, total: round(lines.reduce((s, l) => s + l.total, 0)), summary: summaryOf(rows, aps, switches) };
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
      const per = line.per === "ap" || line.per === "switch" ? line.per : "job";
      lines.push({ key, qty: Math.round(qty * 100) / 100, per });
    }
    if (!lines.length) return { error: `"${name}": add at least one item.` };
    const id = typeof r.id === "string" && /^pk_[a-z0-9]{1,20}$/.test(r.id) ? r.id : `pk_${crypto.randomBytes(4).toString("hex")}`;
    out.push({ id, name, description: text(r.description, 200), aps, chooseAps: r.chooseAps ? true : undefined, lines });
  }
  if (new Set(out.map((o) => o.id)).size !== out.length) return { error: "Two setups have the same id." };
  setPlatformSettings({ planPackages: out });
  return { packages: out };
}
