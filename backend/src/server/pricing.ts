// What a business pays HotspotPro. Every price and switch is set in Super admin → Receive payments.
//
//  - Share of sales: a % of the voucher sales, paid after each 30 days (paid afterwards, nothing sold = nothing to pay).
//  - Flat fee: a price a month for EACH router, paid ahead. Each router has its own paid-until date (routerSubs.ts),
//    so one that is not paid locks alone. Hidden from businesses until it is switched on.
//  - SMS service: only for businesses with SMS switched on. A % of the sales on the share plan, a monthly fee on the flat one.
//  - One-time extras on either plan: remote access, load balancing, their own "Powered by", and wishing customers (premium). Paid once, kept for good.
//
// Sales are written down day by day on the business's own record (the "ledger"), so deleting used vouchers or
// changing a price later does not change what is owed. `accessUntilMs` (or the end of the free period) is the day
// everything is paid up to; on the share plan the bill counts the sales after it.

import { region } from "./region";
import { noteRouters, pairRouters, payRouters } from "./routerSubs";
import { ownerOf, voucherSalesDaysOf } from "./superStats";
import { forEachTenant, getTenant, platformSettings, setPlatformSettings, tenantData, updateTenant, withTenant, type TenantRecord } from "./store";

const DAY = 86400000;
export const MONTH = 30 * DAY;
export const TRIAL_DAYS = 90;
/** A bill smaller than this is carried to the next month. */
export const MIN_BILL = 1;
/** Sales reported late (a router that was offline) still count for this many days. */
const OPEN_DAYS = 3;

export type PayPlan = "percent" | "flat";
export type ExtraKey = "remote" | "balancing" | "brand" | "wishes";
export const EXTRAS: { key: ExtraKey; label: string }[] = [
  { key: "remote", label: "Remote access" },
  { key: "balancing", label: "Load balancing" },
  { key: "brand", label: "Your own “Powered by”" },
  { key: "wishes", label: "Customer wishes" },
];
export type PricingSettings = {
  percentOn?: boolean; percentRate?: number; percentOffAt?: number;
  flatOn?: boolean; smsPercent?: number; smsMonthly?: number;
  extras?: Partial<Record<ExtraKey, number>>;
};
/** One day: sales, whether SMS was on, and how many routers there were. */
export type LedgerDay = { s: number; m?: 1; r?: number };
export type BillLine = { key: string; label: string; detail: string; amount: number; monthly?: boolean };
export type Bill = { plan: PayPlan; lines: BillLine[]; once: number; monthly: number; credit?: number; fromMs: number; throughMs: number | null };

const round2 = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;
const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const floorDay = (ms: number) => Math.floor(ms / DAY) * DAY;
const ceilDay = (ms: number) => Math.ceil(ms / DAY) * DAY;

export function billingCurrency() {
  return (process.env.PAYSTACK_CURRENCY || "GHS").toUpperCase();
}
/** The flat fee: one router, one month. */
export function monthlyPrice() {
  const set = platformSettings().monthlyFee;
  if (set && set > 0) return set;
  const fee = Number(process.env.HOTSPOTPRO_MONTHLY_FEE);
  return Number.isFinite(fee) && fee > 0 ? fee : 6;
}
/** False while nobody has chosen a price (the built-in 6 is used). */
export function monthlyPriceChosen() {
  return Number(platformSettings().monthlyFee) > 0 || Number(process.env.HOTSPOTPRO_MONTHLY_FEE) > 0;
}

export function pricing() {
  const p = platformSettings().pricing ?? {};
  return {
    percentOn: p.percentOn !== false,
    percentRate: p.percentRate ?? 3,
    percentOffAt: p.percentOffAt ?? null,
    flatOn: p.flatOn === true,
    flatPrice: monthlyPrice(),
    flatPriceSet: monthlyPriceChosen(),
    smsPercent: p.smsPercent ?? 0.5,
    smsMonthly: p.smsMonthly ?? 0,
    extras: { remote: p.extras?.remote ?? 0, balancing: p.extras?.balancing ?? 0, brand: p.extras?.brand ?? 0, wishes: p.extras?.wishes ?? 0 } as Record<ExtraKey, number>,
    currency: billingCurrency(),
  };
}

export function setPricing(raw: Record<string, unknown>): { error: string } | { ok: true } {
  const before = platformSettings().pricing ?? {};
  const now = pricing();
  const amount = (v: unknown, old: number, max: number) => {
    if (v === undefined) return old;
    const n = v === "" || v === null ? 0 : Number(v);
    return Number.isFinite(n) && n >= 0 && n <= max ? round2(n) : null;
  };
  const percentRate = amount(raw.percentRate, now.percentRate, 50);
  const smsPercent = amount(raw.smsPercent, now.smsPercent, 50);
  if (percentRate === null || smsPercent === null) return { error: "A share of sales must be between 0% and 50%." };
  const smsMonthly = amount(raw.smsMonthly, now.smsMonthly, 1_000_000);
  const given = (raw.extras ?? {}) as Record<string, unknown>;
  const extras = Object.fromEntries(EXTRAS.map((e) => [e.key, amount(given[e.key], now.extras[e.key], 1_000_000)]));
  if (smsMonthly === null || Object.values(extras).some((v) => v === null)) return { error: "Enter prices as numbers, 0 or more." };
  const percentOn = typeof raw.percentOn === "boolean" ? raw.percentOn : now.percentOn;
  const flatOn = typeof raw.flatOn === "boolean" ? raw.flatOn : now.flatOn;
  if (!percentOn && !flatOn) return { error: "Keep at least one way to pay switched on." };
  if (percentOn && percentRate <= 0) return { error: "Enter the share of sales, for example 3." };
  if (flatOn && !monthlyPriceChosen()) return { error: "Set the flat price for one router first." };
  setPlatformSettings({
    pricing: {
      percentOn, percentRate, flatOn, smsPercent, smsMonthly, extras: extras as Record<ExtraKey, number>,
      // Sales up to the moment the share plan was switched off are still owed.
      percentOffAt: percentOn ? undefined : before.percentOn === false ? before.percentOffAt : Date.now(),
    },
  });
  return { ok: true };
}

// ---------- the business ----------

const value = (tenantId: string, key: string) => tenantData(tenantId)?.state[key]?.value;
type RouterRow = { ip?: string; vendor?: string; multiWanMode?: string; ispLinks?: unknown[]; remoteAccessEnabled?: boolean; remoteAccessHold?: boolean };
const balances = (r: RouterRow | undefined) => !!r?.multiWanMode && r.multiWanMode !== "Single WAN";
const routersOf = (tenantId: string) => {
  const rows = value(tenantId, "routers");
  // Cloud gateways are ours, not a router the business pays for.
  return Array.isArray(rows) ? (rows as RouterRow[]).filter((r) => r && r.vendor !== "Cloud") : [];
};
const smsOn = (tenantId: string) => (value(tenantId, "smsSettings") as { enabled?: boolean } | undefined)?.enabled === true;
export const routerCount = (tenantId: string) => payRouters(tenantId).length;
/** Load balancing the owner switched on themselves. What a router was only set up with by default never counts. */
export const balancingInUse = (tenantId: string) => {
  const chosen = getTenant(tenantId)?.balancingChosen ?? [];
  return chosen.length > 0 && routersOf(tenantId).some((r) => balances(r) && chosen.includes(r.ip ?? ""));
};
/** The owner applied load balancing (or went back to one line) on a router. */
export function noteBalancing(tenantId: string | null, ip: string, mode: string | undefined) {
  if (!tenantId || !mode) return;
  const others = (getTenant(tenantId)?.balancingChosen ?? []).filter((x) => x !== ip);
  updateTenant(tenantId, { balancingChosen: mode === "Single WAN" ? others : [...others, ip] });
}
/**
 * A saved router list cannot switch a paid extra on by itself: new routers start on one internet line and, once
 * it must be bought, without remote access. What already runs is left alone.
 */
export function keepPaidExtras(tenantId: string | null, before: unknown, next: unknown): unknown {
  if (!tenantId || !Array.isArray(next)) return next;
  const balancing = extraState(tenantId, "balancing"), remote = extraState(tenantId, "remote");
  const watch = balancing !== "off" && balancing !== "owned";
  if (!watch && remote !== "buy") return next;
  const old = new Map((Array.isArray(before) ? (before as RouterRow[]) : []).filter(Boolean).map((r) => [r.ip, r]));
  const chosen = getTenant(tenantId)?.balancingChosen ?? [];
  return (next as RouterRow[]).map((row) => {
    if (!row || row.vendor === "Cloud") return row;
    const was = old.get(row.ip);
    let out = row;
    if (watch && balances(row) && !balances(was) && !chosen.includes(row.ip ?? "")) {
      out = { ...out, multiWanMode: "Single WAN", ispLinks: was?.ispLinks ?? (row.ispLinks ?? []).slice(0, 1) };
    }
    if (remote === "buy" && row.remoteAccessHold !== true && (!was || was.remoteAccessHold === true)) out = { ...out, remoteAccessEnabled: false, remoteAccessHold: true };
    return out;
  });
}
/** The platform owner's own business does not pay itself. */
export const platformOwned = (tenant: TenantRecord) => ownerOf(tenant)?.role === "superadmin";
/** A share of sales can only be billed when the business sells in the currency HotspotPro is paid in. */
export const sameCurrency = (tenantId: string) => withTenant(tenantId, () => region().currency) === billingCurrency();

export function planOf(tenant: TenantRecord): PayPlan {
  const p = pricing();
  if (tenant.billPlan === "flat" && p.flatOn) return "flat";
  return p.percentOn ? "percent" : "flat";
}

/** The moment everything is paid (or free) up to. */
export function coverage(tenant: TenantRecord, now = Date.now()) {
  const settings = platformSettings();
  if (typeof tenant.accessUntilMs === "number") return { untilMs: tenant.accessUntilMs, trial: false };
  // When charging was switched on, businesses without paid time get their free period counted from then.
  const start = Math.max(Date.parse(tenant.createdAt) || now, settings.charging?.since ?? 0);
  const free = settings.site?.pricing?.freeMonths;
  return { untilMs: start + (typeof free === "number" ? free * 30 : TRIAL_DAYS) * DAY, trial: true };
}

/** What every router of the business is covered for, whatever was paid for the router itself. */
export function flatFloor(tenant: TenantRecord, now = Date.now()) {
  const until = coverage(tenant, now).untilMs;
  // The share of sales was switched off: the first flat payment is due from that day, not from before it.
  return tenant.billPlan === "flat" ? until : Math.max(until, pricing().percentOffAt ?? 0);
}
/** Each router's own paid-until date on the flat fee. */
export function routerDates(tenant: TenantRecord, now = Date.now()) {
  const floor = flatFloor(tenant, now);
  return pairRouters(tenant, now).pairs.map(({ row, sub }) => ({ row, sub, untilMs: Math.max(floor, sub.sinceMs, sub.untilMs ?? 0) }));
}

/** Add paid months to routers (all of them, or the given subscriptions). A router that ran out starts again from today. */
export function extendRouters(tenantId: string, months: number, opts: { ids?: string[]; auto?: boolean; gift?: boolean } = {}, now = Date.now()) {
  noteRouters(tenantId, now);
  const tenant = getTenant(tenantId);
  if (!tenant) return { missing: 0 };
  const dates = new Map(routerDates(tenant, now).map((d) => [d.sub.id, d.untilMs]));
  const ids = opts.ids ?? [...dates.keys()];
  const subs = (tenant.routerSubs ?? []).map((s) => {
    const until = dates.get(s.id) ?? Math.max(s.untilMs ?? 0, s.sinceMs);
    if (ids.includes(s.id)) {
      const { noAuto: _noAuto, ...rest } = s;
      void _noAuto;
      // The price of a month is kept as an average over the days left, so days given for free are never paid back as money.
      const left = Math.max(0, until - now), added = months * MONTH;
      const price = round2((left * (s.price ?? 0) + (opts.gift ? 0 : added * monthlyPrice())) / Math.max(1, left + added));
      return { ...rest, untilMs: now + left + added, price };
    }
    // Paid for others and left this one out while it was due: do not charge it behind their back.
    return opts.auto && until - now <= 7 * DAY ? { ...s, noAuto: true as const } : s;
  });
  updateTenant(tenantId, { routerSubs: subs });
  return { missing: ids.filter((id) => !subs.some((s) => s.id === id)).length };
}

/**
 * From the flat fee back to the share of sales. The share is one bill for the whole business, so it starts when
 * the first router runs out; what was paid ahead for the others is taken off the next bills.
 */
export function backToShare(tenantId: string, now = Date.now()) {
  const tenant = getTenant(tenantId);
  if (!tenant || planOf(tenant) !== "flat") return void updateTenant(tenantId, { billPlan: "percent" });
  const dates = routerDates(tenant, now);
  const ends = dates.map((d) => d.untilMs);
  const latest = Math.max(flatFloor(tenant, now), ...ends);
  const start = latest < now ? latest : Math.max(now, ends.length ? Math.min(...ends) : latest);
  const price = monthlyPrice();
  const credit = dates.reduce((sum, d) => sum + (Math.max(0, (d.sub.untilMs ?? 0) - start) / MONTH) * Math.min(d.sub.price ?? 0, price), 0);
  updateTenant(tenantId, {
    billPlan: "percent", accessUntilMs: start, flat: undefined,
    billCredit: round2((tenant.billCredit ?? 0) + credit) || undefined,
    routerSubs: (tenant.routerSubs ?? []).map(({ untilMs: _until, price: _price, ...s }) => (void _until, void _price, s)),
  });
}

/** Super admin: let a business use HotspotPro without the subscription, or make it pay again from today. */
export function setFreeAccess(tenantId: string, on: boolean, by: string, now = Date.now()) {
  const tenant = getTenant(tenantId);
  if (!tenant || !!tenant.freeAccess === on) return;
  if (on) return void updateTenant(tenantId, { freeAccess: { at: new Date(now).toISOString(), by } });
  // Nothing is asked for the free time: the days of grace, or the next 30 days of sales, start today.
  const cover = coverage(tenant, now);
  updateTenant(tenantId, { freeAccess: null, ...(platformSettings().charging?.on && cover.untilMs < now ? { accessUntilMs: now } : {}) });
}

/** Write today's and the last days' sales on the business's record. */
export function syncLedger(tenantId: string, now = Date.now()) {
  const tenant = getTenant(tenantId);
  const charging = platformSettings().charging;
  if (!tenant || !charging?.on) return;
  noteRouters(tenantId, now);
  const before = tenant.salesLedger ?? {};
  const next: Record<string, LedgerDay> = { ...before };
  const first = dayOf(charging.since ?? now);
  const today = dayOf(now);
  const open = dayOf(now - OPEN_DAYS * DAY);
  for (const [day, row] of Object.entries(voucherSalesDaysOf(tenantId))) {
    if (day < first || day > today) continue;
    const old = next[day];
    if (old && old.s > 0 && day < open) continue; // closed: later edits do not change it
    const sales = round2(Object.values(row.m).reduce((a, b) => a + b, 0));
    if (sales > (old?.s ?? 0)) next[day] = { ...old, s: sales };
  }
  const t = next[today] ?? { s: 0 };
  next[today] = { ...t, ...(t.m || smsOn(tenantId) ? { m: 1 as const } : {}), r: Math.max(t.r ?? 0, routerCount(tenantId)) };
  const oldest = dayOf(now - 800 * DAY);
  for (const day of Object.keys(next)) if (day < oldest) delete next[day];
  if (JSON.stringify(next) !== JSON.stringify(before)) updateTenant(tenantId, { salesLedger: next });
}
export function syncAllLedgers() {
  if (platformSettings().charging?.on) forEachTenant((t) => syncLedger(t.id));
}

function used(tenant: TenantRecord, fromMs: number, toMs: number) {
  const from = dayOf(ceilDay(fromMs)), to = dayOf(floorDay(toMs));
  const out = { sales: 0, smsSales: 0, smsDays: 0 };
  for (const [day, d] of Object.entries(tenant.salesLedger ?? {})) {
    if (day < from || day >= to) continue;
    out.sales += d.s;
    if (d.m) { out.smsSales += d.s; out.smsDays += 1; }
  }
  return out;
}

export type ExtraState = "off" | "owned" | "free" | "bill" | "buy";
/**
 * off: no price set, so it is not sold. owned: paid for (or given). free: usable now without paying (HotspotPro is
 * free, or the free period runs). bill: already running, so it is on the next bill. buy: must be bought first.
 */
export function extraState(tenantId: string, key: ExtraKey, now = Date.now()): ExtraState {
  const tenant = getTenant(tenantId);
  if (!tenant) return "off";
  if (tenant.extras?.[key] || platformOwned(tenant) || ((key === "brand" || key === "wishes") && tenant.plan === "Pro")) return "owned";
  // Premium from the start: not in the free period, and without a price only the super admin gives it.
  if (key === "wishes") return "buy";
  if (!(pricing().extras[key] > 0)) return "off";
  if (key === "brand") return "buy"; // never part of the free period: customers would see it change back
  if (!platformSettings().charging?.on) return "free";
  const c = coverage(tenant, now);
  if (c.trial && now <= c.untilMs) return "free";
  return key === "balancing" && balancingInUse(tenantId) ? "bill" : "buy";
}
export const mayUse = (tenantId: string | null, key: ExtraKey) => !tenantId || extraState(tenantId, key) !== "buy";
export function giveExtra(tenantId: string, key: ExtraKey, amount: number) {
  const tenant = getTenant(tenantId);
  if (tenant) updateTenant(tenantId, { extras: { ...(tenant.extras ?? {}), [key]: { at: new Date().toISOString(), amount } } });
}
export function takeExtra(tenantId: string, key: ExtraKey) {
  const extras = { ...(getTenant(tenantId)?.extras ?? {}) };
  delete extras[key];
  updateTenant(tenantId, { extras });
}

const num = (n: number) => n.toLocaleString("en-GB", { maximumFractionDigits: 2 });
const many = (n: number, word: string) => `${num(n)} ${word}${n === 1 ? "" : "s"}`;

/** Everything on the bill for one plan. On the flat plan `monthly` is multiplied by the months being paid, for `routers` routers. */
export function billFor(tenant: TenantRecord, plan: PayPlan, now = Date.now(), upToMs = now, routers = Math.max(1, routerCount(tenant.id))): Bill {
  const p = pricing();
  const cover = coverage(tenant, now);
  const lines: BillLine[] = [];
  const add = (line: BillLine) => { if (line.amount > 0) lines.push({ ...line, amount: round2(line.amount) }); };
  const wasFlat = tenant.billPlan === "flat";

  // Share of sales: for businesses on that plan, and for what is still owed on it by one moving to the flat fee.
  const shareEnds = Math.min(upToMs, p.percentOffAt ?? Infinity);
  if ((plan === "percent" || !wasFlat) && shareEnds > cover.untilMs && sameCurrency(tenant.id)) {
    const u = used(tenant, cover.untilMs, shareEnds);
    add({ key: "sales", label: `${num(p.percentRate)}% of your sales`, detail: `Sales of ${num(round2(u.sales))}`, amount: (u.sales * p.percentRate) / 100 });
    add({ key: "sms-sales", label: `SMS service, ${num(p.smsPercent)}% of your sales`, detail: `Sales of ${num(round2(u.smsSales))} on days with SMS on`, amount: (u.smsSales * p.smsPercent) / 100 });
  }
  // Flat plan: SMS used since the last payment and not paid yet, while a router was working.
  const smsPaid = tenant.flat?.smsUntilMs ?? 0;
  if (tenant.flat) {
    const open = Math.max(cover.untilMs, ...routerDates(tenant, now).map((d) => d.untilMs));
    const u = used(tenant, Math.max(tenant.flat.fromMs, smsPaid), Math.min(now, open));
    add({ key: "sms-days", label: "SMS service so far", detail: `${many(u.smsDays, "day")} since your last payment`, amount: (u.smsDays / 30) * p.smsMonthly });
  }
  if (extraState(tenant.id, "balancing", now) === "bill") add({ key: "balancing", label: "Load balancing", detail: "One time, then it is yours", amount: p.extras.balancing });
  if (plan === "flat") {
    add({ key: "routers", label: `Flat fee, ${many(routers, "router")}`, detail: `${num(p.flatPrice)} a router each month`, amount: routers * p.flatPrice, monthly: true });
    // SMS is for the whole business: once paid with one router it is not asked again with the next.
    if (smsOn(tenant.id) && smsPaid - now <= 7 * DAY) add({ key: "sms", label: "SMS service", detail: "Each month while SMS is on", amount: p.smsMonthly, monthly: true });
  }
  const sum = (monthly: boolean) => round2(lines.filter((l) => !!l.monthly === monthly).reduce((s, l) => s + l.amount, 0));
  const credit = Math.min(tenant.billCredit ?? 0, sum(false));
  if (credit > 0) lines.push({ key: "credit", label: "Paid before", detail: "Taken off this bill", amount: -round2(credit) });
  const left = round2((tenant.billCredit ?? 0) - credit);
  // On the flat fee a payment moves only the dates of the routers in it, never the whole business.
  const share = plan === "percent" || !wasFlat;
  return { plan, lines, once: sum(false), monthly: sum(true), ...(plan === "flat" && left > 0 ? { credit: left } : {}), fromMs: cover.untilMs, throughMs: share && floorDay(now) > cover.untilMs ? floorDay(now) : null };
}
/** Money paid before that also covers part of the months (a payment is never less than the smallest bill). */
export const billCreditUsed = (bill: Bill, months: number) => Math.max(0, Math.min(bill.credit ?? 0, round2(bill.once + bill.monthly * months - MIN_BILL)));
export const billTotal = (bill: Bill, months: number) => round2(bill.once + bill.monthly * months - billCreditUsed(bill, months));

/** The share plan: when the running 30 days end, or when the unpaid ones ended. */
export function sharePeriod(tenant: TenantRecord, now = Date.now()) {
  const base = coverage(tenant, now).untilMs;
  let end = base + MONTH;
  for (; end <= now; end += MONTH) if (billFor(tenant, "percent", now, end).once >= MIN_BILL) return { endMs: end, overdue: true };
  return { endMs: end, overdue: false };
}

/** About what this business brings in each month. */
export function monthlyWorth(tenant: TenantRecord, now = Date.now()) {
  const p = pricing();
  if (tenant.freeAccess) return 0;
  if (planOf(tenant) === "flat") {
    const paid = routerDates(tenant, now).filter((d) => d.untilMs > now).length;
    return round2(paid * p.flatPrice + (paid && smsOn(tenant.id) ? p.smsMonthly : 0));
  }
  if (!sameCurrency(tenant.id)) return 0;
  const u = used(tenant, now - MONTH, now);
  return round2((u.sales * p.percentRate + u.smsSales * p.smsPercent) / 100);
}
