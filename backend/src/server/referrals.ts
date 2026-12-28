// Referral program. Every business has a referral code (its public tag) and a link to the sign-up page
// with that code. A business that signs up through the link is "referred" by it; for the first
// REFERRAL_MONTHS months after it signs up, the referrer earns REFERRAL_RATE of every subscription
// renewal it pays. Earnings build a balance the owner can ask to withdraw; the super admin pays it
// out by hand and marks the request paid (or rejected).

import crypto from "node:crypto";
import type { Session } from "./auth";
import { region } from "./region";
import { toInternational } from "./sms";
import { getState, getTenant, listTenants, tenantByTag, updateTenant, withTenant, type ReferralWithdrawal, type TenantRecord } from "./store";

export const REFERRAL_RATE = 0.2;
export const REFERRAL_MONTHS = 6;
export const MIN_WITHDRAWAL = 20;
const DEFAULT_MONTHLY_FEE = 6;
const DAY = 86400000;

const round2 = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;

/** Only the business owner (not system users, installers or the super admin looking in). */
export function ownerOnly(session: Session | null): session is Session & { tid: string } {
  return !!session && session.role === "admin" && !session.st && session.via !== "installer" && !!session.tid;
}

export function referralCode(tenant: TenantRecord) {
  return tenant.tag.toUpperCase();
}

/** The business a referral code belongs to (codes are not case sensitive). */
export function referrerFor(code: unknown): TenantRecord | null {
  const tag = String(code ?? "").trim().toLowerCase();
  if (!/^[a-z0-9]{4,32}$/.test(tag)) return null;
  const tenant = tenantByTag(tag);
  return tenant && tenant.status === "active" ? tenant : null;
}

/** Link a new business to the one that referred it (once, never to itself). */
export function recordReferral(newTenantId: string, code: unknown) {
  const referrer = referrerFor(code);
  const tenant = getTenant(newTenantId);
  if (!referrer || !tenant || referrer.id === tenant.id || tenant.referredBy) return null;
  updateTenant(newTenantId, { referredBy: referrer.id, referredAt: new Date().toISOString() });
  return referrer;
}

function referralEndsMs(tenant: TenantRecord) {
  const start = Date.parse(tenant.referredAt ?? tenant.createdAt);
  return start + REFERRAL_MONTHS * 30 * DAY;
}

/** What the business pays a month for its subscription (its plan, or the standard fee). */
export function monthlyFee() {
  const sub = getState("subscription")?.value as { monthlyFee?: unknown } | undefined;
  const fee = Number(sub?.monthlyFee);
  return Number.isFinite(fee) && fee > 0 && fee < 100000 ? fee : DEFAULT_MONTHLY_FEE;
}

/**
 * A referred business paid for `months` of subscription: credit its referrer while the referral is
 * still inside its first REFERRAL_MONTHS months. Call inside the paying business's request.
 */
export function creditReferral(payerTenantId: string, months: number, paid: number, now = Date.now()) {
  const payer = getTenant(payerTenantId);
  if (!payer?.referredBy || now > referralEndsMs(payer) || !(paid > 0)) return null;
  const referrer = getTenant(payer.referredBy);
  if (!referrer) return null;
  const earning = {
    id: crypto.randomUUID(),
    at: new Date(now).toISOString(),
    fromTenantId: payer.id,
    fromName: payer.name,
    months,
    paid: round2(paid),
    commission: round2(paid * REFERRAL_RATE),
  };
  updateTenant(referrer.id, { referralEarnings: [earning, ...(referrer.referralEarnings ?? [])].slice(0, 2000) });
  return earning;
}

export function referralSummary(tenantId: string, now = Date.now()) {
  const tenant = getTenant(tenantId);
  if (!tenant) return null;
  const earnings = tenant.referralEarnings ?? [];
  const withdrawals = tenant.referralWithdrawals ?? [];
  const referred = listTenants().filter((t) => t.referredBy === tenantId);
  const monthStart = new Date(new Date(now).getFullYear(), new Date(now).getMonth(), 1).getTime();
  const totalEarned = round2(earnings.reduce((sum, e) => sum + e.commission, 0));
  const withdrawn = round2(withdrawals.filter((w) => w.status !== "rejected").reduce((sum, w) => sum + w.amount, 0));
  const earnedFrom = new Map<string, number>();
  for (const e of earnings) earnedFrom.set(e.fromTenantId, (earnedFrom.get(e.fromTenantId) ?? 0) + e.commission);
  const paidFrom = new Map<string, number>();
  for (const e of earnings) paidFrom.set(e.fromTenantId, (paidFrom.get(e.fromTenantId) ?? 0) + e.paid);
  return {
    code: referralCode(tenant),
    rate: REFERRAL_RATE * 100,
    months: REFERRAL_MONTHS,
    minWithdrawal: MIN_WITHDRAWAL,
    totalReferrals: referred.length,
    activeReferrals: referred.filter((t) => now <= referralEndsMs(t)).length,
    totalEarned,
    thisMonth: round2(earnings.filter((e) => Date.parse(e.at) >= monthStart).reduce((sum, e) => sum + e.commission, 0)),
    available: round2(Math.max(0, totalEarned - withdrawn)),
    pending: round2(withdrawals.filter((w) => w.status === "pending").reduce((sum, w) => sum + w.amount, 0)),
    referrals: referred.map((t) => ({
      name: t.name,
      joinedAt: t.referredAt ?? t.createdAt,
      earningUntil: new Date(referralEndsMs(t)).toISOString(),
      active: now <= referralEndsMs(t),
      earned: round2(earnedFrom.get(t.id) ?? 0),
      paid: round2(paidFrom.get(t.id) ?? 0),
    })),
    earnings: earnings.slice(0, 100).map(({ fromTenantId: _id, ...e }) => e),
    withdrawals,
  };
}

/** Super admin: every referred business, who referred it, and what the referrer has earned from it. */
export function allReferrals(now = Date.now()) {
  const tenants = listTenants();
  const byId = new Map(tenants.map((t) => [t.id, t]));
  return tenants
    .filter((t) => t.referredBy)
    .map((t) => {
      const referrer = byId.get(t.referredBy!);
      const fromThis = (referrer?.referralEarnings ?? []).filter((e) => e.fromTenantId === t.id);
      return {
        id: t.id,
        business: t.name,
        referrerId: referrer?.id ?? t.referredBy!,
        referrer: referrer?.name ?? "Deleted business",
        code: referrer ? referralCode(referrer) : "",
        joinedAt: t.referredAt ?? t.createdAt,
        earningUntil: new Date(referralEndsMs(t)).toISOString(),
        active: now <= referralEndsMs(t),
        payments: fromThis.length,
        paid: round2(fromThis.reduce((sum, e) => sum + e.paid, 0)),
        commission: round2(fromThis.reduce((sum, e) => sum + e.commission, 0)),
      };
    })
    .sort((a, b) => b.joinedAt.localeCompare(a.joinedAt));
}

export function requestWithdrawal(tenantId: string, input: { amount?: unknown; method?: unknown; account?: unknown; accountName?: unknown }) {
  const summary = referralSummary(tenantId);
  if (!summary) return { error: "Unknown business." };
  const amount = round2(Number(input.amount));
  const method = String(input.method ?? "").trim().slice(0, 40);
  const bank = method.startsWith("Bank:");
  const country = withTenant(tenantId, region);
  let account = bank ? String(input.account ?? "").replace(/[^0-9A-Za-z]/g, "").slice(0, 34) : String(input.account ?? "").replace(/[^0-9+]/g, "").slice(0, 16);
  const accountName = String(input.accountName ?? "").trim().slice(0, 80);
  if (!Number.isFinite(amount) || amount <= 0) return { error: "Enter the amount to withdraw." };
  if (amount < MIN_WITHDRAWAL) return { error: `The smallest withdrawal is ${MIN_WITHDRAWAL}.` };
  if (amount > summary.available) return { error: "That is more than your available balance." };
  if (!method) return { error: "Choose how you want to be paid." };
  if (bank && method.length < 8) return { error: "Enter the name of the bank." };
  if (bank ? account.length < 6 : account.replace(/[^0-9]/g, "").length < (country.country === "Ghana" ? 9 : 8)) return { error: bank ? "Enter the bank account number." : "Enter the mobile money number to pay." };
  // Outside Ghana the number is kept with its country code, so whoever pays it sees where it is.
  if (!bank && country.country !== "Ghana") account = `+${toInternational(account, country.dialCode)}`;
  if (accountName.length < 2) return { error: "Enter the name on the account." };
  if (summary.withdrawals.some((w) => w.status === "pending")) return { error: "You already have a withdrawal waiting. Wait for it to be paid first." };
  const withdrawal: ReferralWithdrawal = { id: crypto.randomUUID(), at: new Date().toISOString(), amount, method, account, accountName, status: "pending" };
  const tenant = getTenant(tenantId)!;
  updateTenant(tenantId, { referralWithdrawals: [withdrawal, ...(tenant.referralWithdrawals ?? [])] });
  return { withdrawal };
}
