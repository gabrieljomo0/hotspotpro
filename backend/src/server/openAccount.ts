// Opening an account: the business, its country, the greeting and the sign-in cookie. Used by the sign-up link
// (auth/signup, then auth/set-password) and by the first account of a new site (auth/register).

import { NextResponse } from "next/server";
import { createAccountWithBusiness, createSessionToken, sessionCookie } from "./auth";
import { welcomeAccount } from "./groupInvites";
import { alertSuperAdmin } from "./mail";
import { recordReferral } from "./referrals";
import { REGIONS, type Region } from "./region";
import { noteSignIn } from "./signInDevices";
import { toInternational } from "./sms";
import { addAudit, saveAccount, setState, withTenant } from "./store";

/** A typed phone number as it is kept. Texts go out from the platform's own country, so one from elsewhere keeps its country code. "" when too short. */
export function phoneFrom(typed: string, place?: Region): string {
  const clean = typed.replace(/[^0-9+]/g, "").slice(0, 16);
  const phone = place && place.country !== "Ghana" && clean.replace(/[^0-9]/g, "").length >= 7 ? `+${toInternational(clean, place.dialCode)}`.slice(0, 16) : clean;
  return phone.replace(/[^0-9]/g, "").length >= 9 ? phone : "";
}

export type NewAccount = {
  email: string; phone: string; passwordHash: string; ip: string;
  name?: string; businessName?: string; showNameOnVouchers?: boolean; country?: string; ref?: string; joinGroup?: boolean;
  first?: boolean;
  /** Signed up with only an email or phone: the rest is asked when they open their account. */
  detailsLater?: boolean;
  redirect?: string;
};

export async function openAccount(request: Request, n: NewAccount) {
  const { email, phone, ip, first = false, name = "", businessName = "" } = n;
  const login = email || phone;
  const account = createAccountWithBusiness({ email, phone: phone || undefined, password: "", passwordHash: n.passwordHash, name: name || undefined, businessName, role: first ? "superadmin" : "admin" });
  // Signing up also signs them in.
  saveAccount({ ...account, lastLoginAt: new Date().toISOString() });
  withTenant(account.tenantId, () => {
    const by = `admin:${account.id}`;
    if (REGIONS.some((r) => r.country === n.country)) setState("region", { country: n.country }, by);
    // The company name from sign-up is the business name on the dashboard and, if they ticked it, on printed vouchers.
    if (businessName) setState("branding", { businessName, showNameOnVouchers: n.showNameOnVouchers !== false }, by);
    if (n.detailsLater) setState("businessProfile", { needed: true }, by);
  });
  const called = businessName || name || login;
  const referrer = !first && n.ref ? recordReferral(account.tenantId, n.ref) : null;
  if (referrer) addAudit({ type: "referral", text: `${called} signed up with a referral link`, tenantId: referrer.id, actor: login, ip });
  const welcomed = first
    ? { sms: false, email: false }
    : await welcomeAccount("owner", { phone: n.joinGroup !== false ? phone : "", email, name, business: businessName || name }).catch(() => ({ sms: false, email: false }));
  console.log(`[auth] ${first ? "SUPER ADMIN" : "business"} account created: ${login}`);
  addAudit({
    type: first ? "super-admin-created" : "signup",
    text: first ? `${login} created the super admin account` : `${login} registered the business "${called}"`,
    tenantId: account.tenantId,
    actor: login,
    ip,
  });
  if (!first) void alertSuperAdmin(called, name, email, phone, referrer?.name ?? null);
  const response = NextResponse.json({ success: true, role: "admin", super: first, name, email, emailSent: welcomed.email, groupInviteSent: welcomed.sms, ...(n.redirect ? { redirect: n.redirect } : {}) });
  response.cookies.set(sessionCookie(createSessionToken({ sub: account.id, role: "admin", email: login, tid: account.tenantId, sup: first || undefined })));
  noteSignIn(request, response, account, { quiet: true });
  return response;
}
