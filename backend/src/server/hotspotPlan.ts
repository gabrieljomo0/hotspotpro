// The public Hotspot Plan estimator: what a hotspot of a given type and size costs, worked out from
// the prices the super admin sets (Super admin → Website). Each invoice someone gets is saved with a
// number (EST-0001…) so the super admin can follow it up (Super admin → Hotspot plans).

import crypto from "node:crypto";
import { platformSettings, setPlatformSettings, type EstimateRecord, type PlanPrices, type PlanType } from "./store";
import { siteView } from "./siteSettings";

const DAY = 24 * 60 * 60 * 1000;
const MAX_ESTIMATES = 20000;
const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** The equipment and work for `users` people on a hotspot of this type. Same sums as the public page. */
export function estimateLines(type: PlanType, users: number, p: PlanPrices) {
  const aps = Math.max(1, Math.ceil(users / type.usersPerAp));
  const switches = Math.ceil(aps / Math.max(1, p.apsPerSwitch));
  const cable = aps * p.cableMetersPerAp;
  const rows = [
    { item: "MikroTik router", qty: 1, unit: "piece", price: p.router },
    { item: "Wi-Fi access point", qty: aps, unit: "piece", price: p.accessPoint },
    { item: "PoE switch", qty: switches, unit: "piece", price: p.poeSwitch },
    { item: "Network cable", qty: cable, unit: "metre", price: p.cablePerMeter },
    { item: "Installation (per access point)", qty: aps, unit: "point", price: p.installPerAp },
    { item: "Setup and HotspotPro configuration", qty: 1, unit: "job", price: p.setupFee },
  ].filter((r) => r.qty > 0 && r.price > 0);
  const lines = rows.map((r) => ({ ...r, total: Math.round(r.qty * r.price * 100) / 100 }));
  return { aps, lines, total: Math.round(lines.reduce((sum, l) => sum + l.total, 0) * 100) / 100 };
}

export function createEstimate(input: Record<string, unknown>) {
  const site = siteView();
  if (!site.nav.plan) return { error: "Hotspot Plan is closed right now." };
  const type = site.planTypes.find((t) => t.id === input.typeId);
  if (!type) return { error: "Choose the kind of hotspot." };
  const users = Math.round(Number(input.users));
  if (!(users >= 1 && users <= 100000)) return { error: "Enter how many people will use it at the same time." };
  const name = text(input.name, 80);
  const phone = text(input.phone, 30).replace(/[^0-9+]/g, "");
  const email = text(input.email, 120).toLowerCase();
  if (!name) return { error: "Enter your name for the invoice." };
  if (!/^\+?\d{9,15}$/.test(phone)) return { error: "Enter a phone number we can reach you on." };
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "That email does not look right." };

  const { lines, total } = estimateLines(type, users, site.planPrices);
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
    name, phone, email: email || undefined, location: text(input.location, 120) || undefined,
    typeId: type.id, typeName: type.name, users, lines, total,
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
