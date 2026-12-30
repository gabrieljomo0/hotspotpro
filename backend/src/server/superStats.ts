// Read-only numbers about every business, for the super admin. Reads each business's data
// directly (no business context is selected, so nothing can be changed from here).

import { packageText, type Pkg } from "./packages";
import { sellerFinder } from "./voucherSide";
import { isSale, priceMap, saleValue, withPastSales } from "./saleRecords";
import { billFor, billTotal, EXTRAS, MIN_BILL, monthlyWorth, planOf } from "./pricing";
import { accessDecision } from "./accessGate";
import { gatewayInUse, isLoginGateway } from "./cloudGateway";
import { controlStatus } from "./control";
import { countExamples } from "./examples";
import { type PaymentRecord, type TenantRecord, listAccounts, listTenants, routerLogsOf, tenantData, withTenant } from "./store";

/** Cloud gateways are not routers: they are left out of router counts, alerts and lists here. */
const physicalRouters = <T extends Record<string, unknown>>(rows: T[]): T[] => rows.filter((r) => r?.vendor !== "Cloud");

type Row = Record<string, unknown>;

function slice(tenantId: string, key: string): Row[] {
  const value = tenantData(tenantId)?.state[key]?.value;
  return Array.isArray(value) ? (value as Row[]).filter((r) => r && typeof r === "object") : [];
}

const day = (iso: string) => iso.slice(0, 10);
/** "23 Dec 2026": the one date style. */
export const niceDay = (ms: number) => new Date(ms).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
const niceTime = (ms: number) => `${niceDay(ms)}, ${new Date(ms).toISOString().slice(11, 16)}`;
const OPEN_MS = 20 * 60 * 1000;

export type TenantStats = {
  routers: number;
  routersOnline: number;
  /** Set up and not switched off by the owner, so expected to be on. */
  routersExpected: number;
  vouchers: number;
  vouchersUsed: number;
  agents: number;
  installers: number;
  packages: number;
  activeUsers: number;
  sessionsLive: number;
  paymentsPaid: number;
  paymentsPending: number;
  revenue: Record<string, number>;
  revenueToday: Record<string, number>;
  revenue30d: Record<string, number>;
  dataBytes: number;
  lastActivityAt: string | null;
};

const add = (into: Record<string, number>, currency: string, amount: number) => {
  into[currency] = Math.round(((into[currency] ?? 0) + amount) * 100) / 100;
};

export function statsFor(tenantId: string): TenantStats {
  const data = tenantData(tenantId);
  const now = Date.now();
  const today = day(new Date(now).toISOString());
  const since30 = now - 30 * 86400000;
  const payments: PaymentRecord[] = data ? Object.values(data.payments) : [];
  const revenue: Record<string, number> = {};
  const revenueToday: Record<string, number> = {};
  const revenue30d: Record<string, number> = {};
  let paid = 0, pending = 0;
  for (const p of payments) {
    if (p.status === "pending") pending++;
    if (p.status !== "paid") continue;
    paid++;
    const cur = p.currency || "GHS";
    add(revenue, cur, p.amount);
    const at = p.paidAt ?? p.createdAt;
    if (day(at) === today) add(revenueToday, cur, p.amount);
    if (Date.parse(at) >= since30) add(revenue30d, cur, p.amount);
  }
  const routers = physicalRouters(slice(tenantId, "routers"));
  // Live state from check-ins, the same as the Routers and Network pages.
  const live = routersAcrossPlatform(now, tenantId);
  const vouchers = slice(tenantId, "vouchers");
  const sessions = data ? Object.values(data.radiusSessions) : [];
  let bytes = 0;
  for (const s of sessions) if (!s.simulated) bytes += s.bytesIn + s.bytesOut;
  const stamps: string[] = [];
  if (data) {
    // What people did, not what the server or a router check-in saved by itself.
    for (const doc of Object.values(data.state)) if (/^(admin|agent|installer|staff):/.test(doc.updatedBy)) stamps.push(doc.updatedAt);
    for (const p of payments) stamps.push(p.paidAt ?? p.createdAt);
    for (const s of sessions) if (!s.simulated) stamps.push(s.updatedAt);
  }
  return {
    routers: routers.length,
    routersOnline: live.filter((r) => r.live === "online").length,
    routersExpected: live.filter((r) => r.live !== "disabled" && r.group !== "pending").length,
    vouchers: vouchers.length,
    vouchersUsed: vouchers.filter((v) => v.status === "Used" || v.status === "Expired").length,
    // Without the owner's own agent profile.
    agents: slice(tenantId, "agents").filter((a) => !a.isDefault).length,
    installers: slice(tenantId, "installers").length,
    packages: slice(tenantId, "packages").length,
    activeUsers: slice(tenantId, "activeUsers").length,
    sessionsLive: sessions.filter((s) => !s.simulated && !s.stoppedAt && now - Date.parse(s.updatedAt) < OPEN_MS).length,
    paymentsPaid: paid,
    paymentsPending: pending,
    revenue,
    revenueToday,
    revenue30d,
    dataBytes: bytes,
    lastActivityAt: stamps.sort().at(-1) ?? null,
  };
}

/** Paid customer payments (online sales) per day, all time: { "2026-12-11": { n: 3, m: { GHS: 15 } } }.
 *  Small enough to send whole, so the super admin pages can total any period the picker chooses. */
export type SalesDays = Record<string, { n: number; m: Record<string, number> }>;
export function salesDaysOf(tenantId: string): SalesDays {
  const out: SalesDays = {};
  for (const p of Object.values(tenantData(tenantId)?.payments ?? {})) {
    if (p.status !== "paid") continue;
    const d = day(p.paidAt ?? p.createdAt);
    const row = (out[d] ??= { n: 0, m: {} });
    row.n += 1;
    add(row.m, p.currency || "GHS", p.amount);
  }
  return out;
}

/**
 * Voucher sales per day, all time, counted with the business dashboard's own rule: a voucher that was
 * used and paid for (not a giveaway or free trial), worth its package price, on the day it was used.
 * `on` is how many of them were bought online (Mobile Money on the login page); the rest are walk-in.
 */
export type VoucherSalesDays = Record<string, { n: number; on: number; m: Record<string, number> }>;
export function voucherSalesDaysOf(tenantId: string): VoucherSalesDays {
  const price = priceMap(slice(tenantId, "packages"), slice(tenantId, "deletedPackages"));
  const pays = Object.values(tenantData(tenantId)?.payments ?? {});
  const currency = pays.find((p) => p.currency)?.currency || "GHS";
  const out: VoucherSalesDays = {};
  for (const v of withPastSales(slice(tenantId, "vouchers"), slice(tenantId, "salesHistory"))) {
    if (!isSale(v)) continue;
    const at = Number(v.usedAtMs ?? v.generatedAtMs);
    if (!Number.isFinite(at) || at <= 0) continue;
    const row = (out[day(new Date(at).toISOString())] ??= { n: 0, on: 0, m: {} });
    row.n += 1;
    if (v.saleType === "Online") row.on += 1;
    add(row.m, currency, saleValue(v, price));
  }
  return out;
}

let dataDaysCache: { at: number; days: Record<string, number> } | null = null;
/** Data that passed through every business's routers, per day (kept 400 days). Worked out at most once a minute. */
export function dataDaysAll(now = Date.now()): Record<string, number> {
  if (dataDaysCache && now - dataDaysCache.at < 60_000) return dataDaysCache.days;
  const days: Record<string, number> = {};
  for (const t of listTenants()) {
    const data = tenantData(t.id);
    for (const [key, hours] of Object.entries(data?.usage ?? {})) {
      if (data?.nas?.[key]?.simulatedFor) continue; // sample data
      for (const [h, b] of Object.entries(hours)) days[h.slice(0, 10)] = (days[h.slice(0, 10)] ?? 0) + b.down + b.up;
    }
  }
  dataDaysCache = { at: now, days };
  return days;
}

export function mergeMoney(into: Record<string, number>, from: Record<string, number>) {
  for (const [cur, amount] of Object.entries(from)) add(into, cur, amount);
}

export function ownerOf(tenant: TenantRecord) {
  const account = listAccounts().find((a) => a.id === tenant.ownerAccountId) ?? listAccounts().find((a) => a.tenantId === tenant.id);
  return account
    ? {
        id: account.id,
        name: account.name ?? "",
        email: account.email,
        phone: account.phone ?? "",
        whatsapp: account.whatsapp ?? "",
        passwordPending: account.passwordPending === true,
        lastLoginAt: account.lastLoginAt ?? null,
        role: account.role,
      }
    : null;
}

const DAY_MS = 86400000;

/** The business's HotspotPro subscription as the super admin needs it: trial, paid, grace or deactivated. */
export function subscriptionOf(tenant: TenantRecord, now = Date.now()) {
  const d = withTenant(tenant.id, () => accessDecision(now));
  return {
    mode: d.mode,
    locked: d.locked,
    given: d.given === true,
    noRouters: d.noRouters === true,
    /** Flat fee: every router with its own date. */
    routers: d.routers?.map(({ id, name, mode, locked, untilMs, graceEndsMs }) => ({ id, name, mode, locked, untilMs, graceEndsMs })) ?? null,
    untilMs: d.untilMs,
    graceEndsMs: d.graceEndsMs,
    daysLeft: Math.max(0, Math.ceil((d.untilMs - now) / DAY_MS)),
    graceDaysLeft: d.mode === "grace" ? Math.max(0, Math.ceil((d.graceEndsMs - now) / DAY_MS)) : 0,
  };
}

type StoredBilling = {
  autoRenew?: boolean;
  months?: number;
  authorization?: { label?: string; reusable?: boolean } | null;
  lastAttemptAt?: string;
  lastResult?: string;
  payments?: Array<{ at: string; amount: number; currency: string; months: number; auto: boolean }>;
};

/** Paystack renewal, without the saved card's charge code. */
function billingOf(tenant: TenantRecord) {
  const b = ((tenant as TenantRecord & { billing?: StoredBilling }).billing ?? {}) as StoredBilling;
  const payments = b.payments ?? [];
  const lastPaidAt = payments[0]?.at ?? null;
  const failed = !!b.lastAttemptAt && (!lastPaidAt || Date.parse(lastPaidAt) < Date.parse(b.lastAttemptAt));
  return {
    autoRenew: b.autoRenew === true && b.authorization?.reusable === true,
    method: b.authorization?.label ?? null,
    lastAttemptAt: b.lastAttemptAt ?? null,
    lastResult: b.lastResult ?? null,
    lastRenewalFailed: failed,
    paidCount: payments.length,
    lastPaidAt,
  };
}

/** Why this business may need a hand, most urgent first. */
function helpReasons(
  tenant: TenantRecord,
  owner: ReturnType<typeof ownerOf>,
  stats: TenantStats,
  sub: ReturnType<typeof subscriptionOf>,
  billing: ReturnType<typeof billingOf>,
  now = Date.now(),
) {
  const out: { code: string; text: string; urgent: boolean }[] = [];
  if (tenant.status === "suspended") out.push({ code: "suspended", text: "Suspended by you", urgent: true });
  else if (sub.locked) out.push({ code: "locked", text: "Subscription ran out: Wi-Fi deactivated", urgent: true });
  else if (sub.mode === "grace") out.push({ code: "grace", text: `${sub.routers ? `Payment due for ${sub.routers.filter((r) => r.mode === "grace").map((r) => r.name).join(", ")}` : "Subscription ended"}: ${sub.graceDaysLeft} day${sub.graceDaysLeft === 1 ? "" : "s"} left to renew`, urgent: true });
  // On the share of sales the running 30 days simply end and a bill is made: nothing to chase yet.
  else if (!sub.noRouters && sub.daysLeft <= 7 && !(sub.mode === "paid" && planOf(tenant) === "percent")) out.push({ code: "ending", text: `${sub.mode === "trial" ? "Trial" : "Subscription"} ends in ${sub.daysLeft} day${sub.daysLeft === 1 ? "" : "s"}`, urgent: false });
  const off = sub.locked ? [] : (sub.routers ?? []).filter((r) => r.locked);
  if (off.length && tenant.status !== "suspended") out.push({ code: "router-locked", text: `Not paid, so switched off: ${off.map((r) => r.name).join(", ")}`, urgent: false });
  if (billing.lastRenewalFailed && billing.lastResult) out.push({ code: "renewal-failed", text: `Automatic renewal failed: ${billing.lastResult}`, urgent: true });
  if (stats.routersExpected > 0 && stats.routersOnline === 0) out.push({ code: "routers-offline", text: stats.routersExpected === 1 ? "Router offline" : `All ${stats.routersExpected} routers offline`, urgent: true });
  else if (stats.routers === 0 && now - Date.parse(tenant.createdAt) > 2 * DAY_MS) out.push({ code: "no-router", text: "Has not added a router yet", urgent: false });
  if (owner && (owner.passwordPending || !owner.lastLoginAt)) out.push({ code: "never-signed-in", text: "Owner has never signed in", urgent: false });
  else if (owner?.lastLoginAt && now - Date.parse(owner.lastLoginAt) > 14 * DAY_MS) out.push({ code: "inactive", text: "Owner not seen for over 2 weeks", urgent: false });
  if (stats.paymentsPending >= 5) out.push({ code: "pending-payments", text: `${stats.paymentsPending} customer payments stuck as pending`, urgent: false });
  return out;
}

export function tenantSummary(tenant: TenantRecord) {
  // Never send the saved card's charge code or referral ledgers to the browser.
  const { billing: _billing, referralEarnings: _earned, referralWithdrawals: _withdrawn, salesLedger: _ledger, supportCode: _code, balancingChosen: _chosen, routerSubs: _subs, ...rest } = tenant as TenantRecord & { billing?: unknown };
  void _code; void _billing; void _earned; void _withdrawn; void _ledger; void _chosen; void _subs;
  const owner = ownerOf(tenant);
  const stats = statsFor(tenant.id);
  const subscription = subscriptionOf(tenant);
  const billing = billingOf(tenant);
  const referredBy = tenant.referredBy ? listTenants().find((t) => t.id === tenant.referredBy) : undefined;
  return {
    ...rest,
    owner,
    stats,
    subscription,
    billing,
    pay: { plan: planOf(tenant), due: tenant.freeAccess ? 0 : billTotal({ ...billFor(tenant, planOf(tenant)), monthly: 0 }, 0), extras: EXTRAS.map((e) => ({ key: e.key, label: e.label, owned: !!tenant.extras?.[e.key] })) },
    referredBy: referredBy ? { id: referredBy.id, name: referredBy.name } : null,
    voucherSales: voucherSalesDaysOf(tenant.id),
    help: helpReasons(tenant, owner, stats, subscription, billing),
    examples: countExamples(tenant.id),
    /** A super admin's own business: never cleared or deleted from the platform area. */
    own: listAccounts().some((a) => a.tenantId === tenant.id && a.role === "superadmin"),
  };
}

export function allTenantSummaries() {
  return listTenants().map(tenantSummary);
}

export function signupsPerDay(days = 14) {
  const out: { day: string; count: number }[] = [];
  const tenants = listTenants();
  for (let i = days - 1; i >= 0; i--) {
    const d = day(new Date(Date.now() - i * 86400000).toISOString());
    out.push({ day: d, count: tenants.filter((t) => day(t.createdAt) === d).length });
  }
  return out;
}

export function routersOf(tenantId: string) {
  return physicalRouters(slice(tenantId, "routers")).map((r) => ({
    name: String(r.name ?? ""),
    ip: String(r.ip ?? ""),
    status: String(r.status ?? ""),
    disconnected: Boolean(r.disconnected),
    location: String(r.location ?? ""),
    hasToken: Boolean(r.provisioningToken),
  }));
}

const agentRouters = (a: Record<string, unknown>, names: Map<string, string>) =>
  [...new Set([a.routerIp, ...(Array.isArray(a.routerIps) ? a.routerIps : [])].map((ip) => names.get(String(ip ?? ""))).filter((n): n is string => !!n))];

/** A business's agents, for the super admin (no passwords). Super admin can open each one's agent portal. */
export function agentsOf(tenantId: string) {
  const names = new Map(slice(tenantId, "routers").map((r) => [String(r.ip ?? ""), String(r.name ?? r.ip ?? "")]));
  return slice(tenantId, "agents")
    .filter((a) => a && a.id)
    .map((a) => ({
      id: String(a.id),
      code: String(a.agentCode ?? ""),
      name: String(a.name ?? ""),
      email: String(a.email ?? ""),
      phone: String(a.phone ?? ""),
      role: String(a.role ?? ""),
      status: String(a.status ?? ""),
      isDefault: Boolean(a.isDefault),
      wallet: Number(a.walletBalance ?? 0) || 0,
      lastLogin: String(a.lastLogin ?? ""),
      /** The routers they sell on. */
      routers: agentRouters(a, names),
    }));
}

export function paymentsOf(tenantId: string, limit = 50) {
  const data = tenantData(tenantId);
  return Object.values(data?.payments ?? {})
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, limit);
}

export function smsOf(tenantId: string, limit = 50) {
  return (tenantData(tenantId)?.smsLog ?? []).slice(0, limit);
}

export function sliceInfo(tenantId: string) {
  const data = tenantData(tenantId);
  return Object.entries(data?.state ?? {}).map(([key, doc]) => ({
    key,
    updatedAt: doc.updatedAt,
    updatedBy: doc.updatedBy,
    rev: doc.rev,
    items: Array.isArray(doc.value) ? doc.value.length : null,
  }));
}

export function peopleAcrossPlatform() {
  /** contactId: the same person in the contact book (groupInvites.ts). */
  const rows: { contactId: string; tenantId: string; business: string; kind: "owner" | "super admin" | "staff" | "agent" | "installer"; name: string; email: string; status: string; lastLoginAt?: string | null; joinedAt?: string; agentId?: string; phone?: string; routers?: string[] }[] = [];
  const tenants = listTenants();
  for (const a of listAccounts()) {
    const t = tenants.find((x) => x.id === a.tenantId);
    rows.push({ contactId: a.id, tenantId: a.tenantId, business: t?.name ?? "—", kind: a.role === "superadmin" ? "super admin" : "owner", name: a.name ?? "", email: a.email, status: t?.status === "suspended" ? "Suspended" : "Active", lastLoginAt: a.lastLoginAt ?? null, joinedAt: a.createdAt });
  }
  for (const t of tenants) {
    // The owner is on the system users list too, but is already above.
    for (const r of slice(t.id, "systemUsers")) if (!r.isOwner) rows.push({ contactId: `${t.id}:staff:${String(r.id)}`, tenantId: t.id, business: t.name, kind: "staff", name: String(r.name ?? ""), email: String(r.email ?? ""), phone: String(r.phone ?? ""), status: String(r.status ?? "Active") });
    // So is the owner's own agent profile.
    for (const a of agentsOf(t.id)) if (!a.isDefault) rows.push({ contactId: `${t.id}:${a.id}`, tenantId: t.id, business: t.name, kind: "agent", name: a.name, email: a.email, status: a.status, agentId: a.id, phone: a.phone, routers: a.routers });
    for (const r of slice(t.id, "installers")) rows.push({ contactId: `${t.id}:${String(r.id)}`, phone: String(r.phone ?? ""), tenantId: t.id, business: t.name, kind: "installer", name: String(r.name ?? ""), email: String(r.email ?? ""), status: String(r.status ?? "") });
  }
  return rows;
}

// ---- The platform owner's own money: HotspotPro subscriptions paid through Paystack ----

type SubPayment = { reference: string; at: string; amount: number; currency: string; months: number; channel: string; auto: boolean };

export function platformEarnings(monthlyFee: number, currency: string, now = Date.now()) {
  const today = day(new Date(now).toISOString());
  const since30 = now - 30 * DAY_MS;
  const monthStart = new Date(new Date(now).getFullYear(), new Date(now).getMonth(), 1).getTime();
  const totals = { today: {} as Record<string, number>, month: {} as Record<string, number>, last30: {} as Record<string, number>, all: {} as Record<string, number> };
  const payments: (SubPayment & { tenantId: string; business: string })[] = [];
  const dueSoon: { tenantId: string; business: string; mode: string; daysLeft: number; untilMs: number; autoRenew: boolean; owner: ReturnType<typeof ownerOf> }[] = [];
  /** Every subscription's end date (free and nothing-to-pay ones left out), for any period. */
  const endings: { tenantId: string; business: string; untilMs: number; autoRenew: boolean }[] = [];
  const failed: { tenantId: string; business: string; at: string | null; result: string | null; owner: ReturnType<typeof ownerOf> }[] = [];
  let worth = 0;
  let paying = 0, trial = 0, grace = 0, locked = 0, autoRenew = 0;
  for (const tenant of listTenants()) {
    const b = ((tenant as TenantRecord & { billing?: StoredBilling }).billing ?? {}) as StoredBilling;
    for (const p of (b.payments ?? []) as SubPayment[]) {
      payments.push({ ...p, tenantId: tenant.id, business: tenant.name });
      const cur = p.currency || currency;
      add(totals.all, cur, p.amount);
      const at = Date.parse(p.at);
      if (day(p.at) === today) add(totals.today, cur, p.amount);
      if (at >= since30) add(totals.last30, cur, p.amount);
      if (at >= monthStart) add(totals.month, cur, p.amount);
    }
    if (tenant.status !== "active") continue;
    // The platform owner's own business is not a customer.
    if (ownerOf(tenant)?.role === "superadmin") continue;
    const sub = subscriptionOf(tenant, now);
    const bill = billingOf(tenant);
    if (sub.mode === "paid") { paying++; worth += monthlyWorth(tenant, now); }
    else if (sub.mode === "trial") trial++;
    else if (sub.mode === "grace") grace++;
    if (sub.locked) locked++;
    if (bill.autoRenew) autoRenew++;
    const nothingOwed = sub.mode === "paid" && planOf(tenant) === "percent" && billFor(tenant, "percent", now).once < MIN_BILL;
    if (!sub.noRouters && !nothingOwed && !sub.given && sub.mode !== "free") {
      // On the flat fee each router has its own end date.
      for (const untilMs of sub.routers?.length ? sub.routers.map((r) => r.untilMs) : [sub.untilMs]) endings.push({ tenantId: tenant.id, business: tenant.name, untilMs, autoRenew: bill.autoRenew });
    }
    if (!sub.locked && !sub.noRouters && !nothingOwed && (sub.mode === "grace" || sub.daysLeft <= 7)) {
      dueSoon.push({ tenantId: tenant.id, business: tenant.name, mode: sub.mode, daysLeft: sub.mode === "grace" ? -sub.graceDaysLeft : sub.daysLeft, untilMs: sub.untilMs, autoRenew: bill.autoRenew, owner: ownerOf(tenant) });
    }
    if (bill.lastRenewalFailed) failed.push({ tenantId: tenant.id, business: tenant.name, at: bill.lastAttemptAt, result: bill.lastResult, owner: ownerOf(tenant) });
  }
  payments.sort((a, b) => b.at.localeCompare(a.at));
  dueSoon.sort((a, b) => a.untilMs - b.untilMs);
  return {
    price: { monthlyFee, currency },
    totals,
    // What the paying businesses bring in each month: their flat fees, or the share of their last 30 days' sales.
    monthlyRecurring: { [currency]: Math.round(worth * 100) / 100 },
    counts: { paying, trial, grace, locked, autoRenew },
    payments: payments.slice(0, 5000),
    dueSoon,
    endings,
    failed,
  };
}

// ---- Requests from business owners that wait on the super admin ----

export function gatewayRequests(handled: string[]) {
  const rows: { key: string; tenantId: string; business: string; owner: ReturnType<typeof ownerOf>; gatewayName: string; loginUrl: string; testUsername: string; reason: string; requestedAt: string; handled: boolean }[] = [];
  for (const tenant of listTenants()) {
    for (const r of slice(tenant.id, "paymentGatewayRequests")) {
      const key = `${tenant.id}:${String(r.id ?? "")}`;
      rows.push({
        key,
        tenantId: tenant.id,
        business: tenant.name,
        owner: ownerOf(tenant),
        gatewayName: String(r.gatewayName ?? ""),
        loginUrl: String(r.loginUrl ?? ""),
        testUsername: String(r.testUsername ?? ""),
        reason: String(r.reason ?? ""),
        requestedAt: String(r.requestedAt ?? ""),
        handled: handled.includes(key),
      });
    }
  }
  return rows.sort((a, b) => Number(a.handled) - Number(b.handled));
}

/**
 * Router adds that were started but never finished, across every business: the admin filled in the
 * details (or got the setup command) but no router row exists for that setup yet.
 */
export function unfinishedRouterSetups() {
  const out: Array<{
    tenantId: string;
    business: string;
    owner: { name: string; email: string } | null;
    token: string;
    vendor: string;
    name: string;
    stage: "details" | "command";
    site: string;
    startedAtMs: number;
    updatedAtMs: number;
  }> = [];
  for (const tenant of listTenants()) {
    const linked = new Set(physicalRouters(slice(tenant.id, "routers")).map((r) => String(r.provisioningToken ?? "")).filter(Boolean));
    const sites = new Map(slice(tenant.id, "businessLocations").map((l) => [String(l.id ?? ""), String(l.name ?? "")]));
    const owner = ownerOf(tenant);
    for (const s of slice(tenant.id, "routerSetups")) {
      const token = String(s.token ?? "");
      if (!token || linked.has(token)) continue;
      const form = (s.form && typeof s.form === "object" ? s.form : {}) as Row;
      const siteChoice = String(form.siteChoice ?? "");
      out.push({
        tenantId: tenant.id,
        business: tenant.name,
        owner: owner ? { name: owner.name, email: owner.email } : null,
        token,
        vendor: String(s.vendor ?? "MikroTik"),
        name: String(form.name ?? ""),
        stage: s.stage === "details" ? "details" : "command",
        site: siteChoice === "__new__" ? String(form.newSiteName ?? "") : (sites.get(siteChoice) ?? ""),
        startedAtMs: Number(s.startedAtMs) || 0,
        updatedAtMs: Number(s.updatedAtMs) || 0,
      });
    }
  }
  return out.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
}

/** A router counts as archived when it finished setup but has not been in use for this long. Same rule as the Routers page. */
const ARCHIVE_AFTER_MS = 30 * 24 * 60 * 60 * 1000;

export type PlatformRouter = {
  tenantId: string;
  business: string;
  owner: { name: string; email: string } | null;
  site: string;
  name: string;
  ip: string;
  vendor: string;
  model: string;
  /** online | offline | disabled (from check-ins, like the business's own Routers page) */
  live: "online" | "offline" | "disabled";
  /** active | pending | archived */
  group: "active" | "pending" | "archived";
  provisioningStatus: string;
  loginMode: string;
  clients: number;
  cpu: number;
  memory: number;
  lastCheckInAt: string | null;
  lastUsedAt: string | null;
  provisionedAt: string | null;
  lastError: string | null;
  activity: Array<{ at: string; text: string }>;
};

/** Every router of every business, with its live state, for the super admin. Read-only. */
export function routersAcrossPlatform(now = Date.now(), onlyTenantId?: string): PlatformRouter[] {
  const out: PlatformRouter[] = [];
  for (const tenant of listTenants()) {
    if (onlyTenantId && tenant.id !== onlyTenantId) continue;
    const list = physicalRouters(slice(tenant.id, "routers"));
    if (!list.length) continue;
    const sites = new Map(slice(tenant.id, "businessLocations").map((l) => [String(l.id ?? ""), String(l.name ?? "")]));
    const enabledRaw = tenantData(tenant.id)?.state.routerEnabled?.value;
    const enabled = enabledRaw && typeof enabledRaw === "object" ? (enabledRaw as Record<string, boolean>) : {};
    const owner = ownerOf(tenant);
    for (const r of list) {
      const ip = String(r.ip ?? "");
      if (!ip) continue;
      const control = withTenant(tenant.id, () => controlStatus(ip, list as Parameters<typeof controlStatus>[1]));
      const provisioned = r.provisioningStatus === "Provisioned";
      let live: PlatformRouter["live"] = "offline";
      if (enabled[ip] === false) live = "disabled";
      else if (r.disconnected || control?.lostSignal) live = "offline";
      else if (isLoginGateway(r)) live = gatewayInUse(r, now) ? "online" : "offline";
      else if (control?.hasToken && !control.lastCheckInAt && provisioned) live = "offline";
      else if (control?.lastCheckInAt) live = "online";
      else if (r.status === "Online" || enabled[ip]) live = "online";
      const ms = (v: unknown) => (typeof v === "string" ? Date.parse(v) || 0 : 0);
      const last = Math.max(ms(control?.lastCheckInAt), ms(r.unarchivedAt), ms(r.provisionedAt), isLoginGateway(r) ? ms(r.lastActiveAt) : 0);
      const group: PlatformRouter["group"] = !provisioned
        ? "pending"
        : live !== "online" && last > 0 && now - last > ARCHIVE_AFTER_MS
          ? "archived"
          : "active";
      const activity = Array.isArray(r.activity)
        ? (r.activity as Array<{ at?: unknown; text?: unknown }>)
            .filter((a) => a && typeof a.text === "string")
            .map((a) => ({ at: String(a.at ?? ""), text: String(a.text) }))
            .slice(0, 8)
        : [];
      out.push({
        tenantId: tenant.id,
        business: tenant.name,
        owner: owner ? { name: owner.name, email: owner.email } : null,
        site: sites.get(String(r.siteId ?? "")) ?? String(r.location ?? ""),
        name: String(r.name ?? ip),
        ip,
        vendor: String(r.vendor ?? "MikroTik"),
        model: String(r.model ?? r.ruijieKind ?? r.deviceKind ?? ""),
        live,
        group,
        provisioningStatus: String(r.provisioningStatus ?? ""),
        loginMode: String(r.loginMode ?? ""),
        clients: Number(r.clients) || 0,
        cpu: Number(r.cpu) || 0,
        memory: Number(r.memory) || 0,
        lastCheckInAt: control?.lastCheckInAt ?? null,
        lastUsedAt: last ? new Date(last).toISOString() : null,
        provisionedAt: typeof r.provisionedAt === "string" ? r.provisionedAt : null,
        lastError: typeof r.lastError === "string" && r.lastError ? r.lastError : null,
        activity,
      });
    }
  }
  return out.sort((a, b) => a.business.localeCompare(b.business) || a.name.localeCompare(b.name));
}

/** Everything going on in one business, for the super admin's business page. Read-only; no passwords. */
export function businessPicture(tenantId: string) {
  const str = (v: unknown) => (typeof v === "string" ? v : v == null ? "" : String(v));
  const routers = routersAcrossPlatform(Date.now(), tenantId);
  const sites = slice(tenantId, "businessLocations").map((l) => ({
    id: str(l.id),
    name: str(l.name),
    createdAt: str(l.createdAt),
    enabled: l.enabled !== false,
    routers: routers.filter((r) => r.site === str(l.name)).length,
    online: routers.filter((r) => r.site === str(l.name) && r.live === "online").length,
  }));
  const packages = slice(tenantId, "packages").map((p) => ({
    name: str(p.name),
    price: str(p.price),
    validity: p.durationValue ? packageText(p as unknown as Pkg) : str(p.validity),
    speed: [str(p.download), str(p.upload)].filter(Boolean).join(" / "),
    status: str(p.status) || "Active",
  }));
  const voucherRows = slice(tenantId, "vouchers");
  const voucherCounts: Record<string, number> = {};
  for (const v of voucherRows) voucherCounts[str(v.status) || "Unknown"] = (voucherCounts[str(v.status) || "Unknown"] ?? 0) + 1;
  const vouchers = voucherRows
    .slice()
    .sort((a, b) => (Number(b.generatedAtMs) || 0) - (Number(a.generatedAtMs) || 0))
    .slice(0, 50)
    .map((v) => ({ code: str(v.code), packageName: str(v.packageName), status: str(v.status), saleType: str(v.saleType), generatedAt: Number(v.generatedAtMs) > 0 ? new Date(Number(v.generatedAtMs)).toISOString() : "", redeemerPhone: str(v.redeemerPhone) }));
  const routerName = new Map(routers.map((r) => [r.ip, r.name]));
  const activeUsers = slice(tenantId, "activeUsers")
    .slice(0, 200)
    .map((u) => ({
      voucher: str(u.voucherUsername),
      phone: str(u.phone),
      package: str(u.package),
      router: routerName.get(str(u.routerIp)) ?? str(u.routerIp),
      timeLeft: str(u.timeLeft),
      dataUsed: str(u.dataUsed),
      status: str(u.status),
      device: str(u.deviceType),
      ip: str(u.ipAddress),
    }));
  const systemUsers = slice(tenantId, "systemUsers").map((u) => ({
    name: str(u.name),
    email: str(u.email),
    phone: str(u.phone),
    role: str(u.accessRoleKey),
    isOwner: Boolean(u.isOwner),
    allSites: Boolean(u.allSites),
    createdAt: str(u.createdAt),
  }));
  const dashboardActivity = slice(tenantId, "activityLog")
    .slice(0, 300)
    .map((a) => ({ at: str(a.timestamp), category: str(a.category), text: str(a.message) }));
  const setups = unfinishedRouterSetups().filter((s) => s.tenantId === tenantId);
  // What the business itself chose for "Powered by" on its portals (per site).
  const state = tenantData(tenantId)?.state ?? {};
  const configs = (state.captivePortalConfigs?.value ?? {}) as Record<string, Record<string, unknown>>;
  const siteName = new Map(sites.map((x) => [x.id, x.name]));
  const routerLabel = new Map(routers.map((r) => [r.ip, r.name]));
  const ownPoweredBy = Object.entries(configs).map(([k, c]) => [siteName.get(k) || routerLabel.get(k) || k, c] as const)
    .map(([where, c]) => ({ where, show: c?.showPoweredBy !== false, name: str(c?.poweredByName).slice(0, 60), businessName: str(c?.businessName) }));
  const siteView = siteOverview(tenantId, routers);
  return { routersLive: routers, setups, sites, packages, voucherCounts, vouchers, activeUsers, systemUsers, dashboardActivity, ownPoweredBy, siteView };
}

/**
 * The business site by site, for the super admin: each site's routers (live state, recent router log and
 * activity), the agents selling on them (stock, sales, what they did lately), the team members who can
 * work there, and what may need a hand. Routers with no site are grouped under "No site".
 */
function siteOverview(tenantId: string, live: PlatformRouter[]) {
  const str = (v: unknown) => (typeof v === "string" ? v : v == null ? "" : String(v));
  const now = Date.now();
  const routersRaw = physicalRouters(slice(tenantId, "routers"));
  const liveByIp = new Map(live.map((r) => [r.ip, r]));
  const agents = slice(tenantId, "agents");
  const vouchers = slice(tenantId, "vouchers");
  const batches = slice(tenantId, "voucherBatches");
  const users = slice(tenantId, "systemUsers");
  const prices = priceMap(slice(tenantId, "packages"), slice(tenantId, "deletedPackages"));
  const sales = withPastSales(vouchers, slice(tenantId, "salesHistory")).filter(isSale);
  const siteIds = new Set(slice(tenantId, "businessLocations").map((l) => str(l.id)));
  const sites = [...slice(tenantId, "businessLocations").map((l) => ({ id: str(l.id), name: str(l.name) })), { id: "", name: "No site" }];

  const out = sites.map((site) => {
    const mine = routersRaw.filter((r) => (siteIds.has(str(r.siteId)) ? str(r.siteId) : "") === site.id);
    const ips = new Set(mine.map((r) => str(r.ip)));
    const routers = mine.map((r) => {
      const l = liveByIp.get(str(r.ip));
      const token = str(r.provisioningToken);
      const logs = token ? withTenant(tenantId, () => routerLogsOf(token)).slice(-25).reverse() : [];
      return {
        ip: str(r.ip),
        name: str(r.name),
        live: l?.live ?? "offline",
        group: l?.group ?? "pending",
        clients: l?.clients ?? 0,
        lastCheckInAt: l?.lastCheckInAt ?? null,
        lastError: l?.lastError ?? null,
        activity: l?.activity ?? [],
        logs: logs.map((x) => ({ at: x.at, topics: x.topics, message: x.message })),
      };
    });
    const sellerOf = sellerFinder(batches as never, agents as never);
    const siteAgents = agents
      .filter((a) => {
        const extra = Array.isArray(a.routerIps) ? (a.routerIps as unknown[]).map(str) : [];
        return ips.has(str(a.routerIp)) || extra.some((ip) => ips.has(ip));
      })
      .map((a) => {
        const id = str(a.id);
        const held = vouchers.filter((v) => sellerOf(v) === id);
        // The same rule as the agent's own sales: used and paid for, at the price it was sold at.
        const soldList = sales.filter((v) => sellerOf(v) === id);
        const saleMs = (v: Record<string, unknown>) => Number(v.usedAtMs ?? v.activatedAtMs ?? v.generatedAtMs) || 0;
        const recentSold = soldList.filter((v) => now - saleMs(v) < 7 * DAY_MS);
        const received = batches.filter((b) => { const to = b.assignedAgentIds; return Array.isArray(to) && to.length ? to.includes(id) : str(b.agentId) === id; });
        const activity = [
          // A batch or sale whose date cannot be read is left out rather than breaking the page.
          ...received.map((b) => ({ ...b, ms: Number(b.createdAtMs) || Date.parse(str(b.createdAt)) || 0 }) as Row & { ms: number }).filter((b) => b.ms > 0).map((b) => ({ at: new Date(b.ms).toISOString(), text: `Received ${Number(b.count) || 0} × ${str(b.packageName)} vouchers` })),
          ...soldList.filter((v) => saleMs(v) > 0).map((v) => ({ at: new Date(saleMs(v)).toISOString(), text: `Sold ${str(v.packageName)} (${str(v.code)})` })),
        ].sort((x, y) => (x.at < y.at ? 1 : -1)).slice(0, 20);
        const lastSale = soldList.reduce((m, v) => Math.max(m, saleMs(v)), 0);
        return {
          id,
          name: str(a.name),
          phone: str(a.phone),
          role: str(a.title) || str(a.role),
          status: str(a.status),
          isDefault: a.isDefault === true,
          lastLogin: str(a.lastLogin),
          stockLeft: held.filter((v) => str(v.status) === "Available").length,
          sold7d: recentSold.length,
          sales7d: Math.round(recentSold.reduce((n, v) => n + saleValue(v, prices), 0) * 100) / 100,
          soldTotal: soldList.length,
          lastSaleAt: lastSale ? new Date(lastSale).toISOString() : null,
          activity,
        };
      });
    const people = users
      .filter((u) => u.isOwner === true || u.allSites === true || (site.id && Array.isArray(u.siteIds) && (u.siteIds as unknown[]).map(str).includes(site.id)) || (Array.isArray(u.routerIps) && (u.routerIps as unknown[]).map(str).some((ip) => ips.has(ip))))
      .map((u) => ({ name: str(u.name), email: str(u.email), phone: str(u.phone), role: str(u.accessRoleKey), isOwner: u.isOwner === true, allSites: u.allSites === true }));

    // What may need a hand at this site.
    const help: string[] = [];
    for (const r of routers) {
      if (r.group === "pending") help.push(`${r.name}: setup not finished`);
      else if (r.live === "offline") help.push(`${r.name}: offline${r.lastCheckInAt ? ` since ${niceTime(Date.parse(r.lastCheckInAt))}` : ""}`);
      if (r.lastError) help.push(`${r.name}: ${r.lastError}`);
      const errs = r.logs.filter((x) => /error|critical/i.test(x.topics)).length;
      if (errs >= 3) help.push(`${r.name}: ${errs} errors in its recent log`);
    }
    for (const a of siteAgents) {
      if (a.isDefault) continue;
      if (a.status === "Suspended" || a.status === "Pending" || a.status === "Incomplete") help.push(`Agent ${a.name}: ${a.status.toLowerCase()}`);
      else if (a.stockLeft === 0 && a.soldTotal > 0) help.push(`Agent ${a.name}: has no vouchers left to sell`);
      else if (a.soldTotal > 0 && a.sold7d === 0) help.push(`Agent ${a.name}: no sales in the last 7 days`);
    }
    return { id: site.id, name: site.name, routers, agents: siteAgents, people, help };
  });
  return out.filter((s) => s.id || s.routers.length || s.agents.length);
}
