import { atLimit, clientIp, limited } from "@/server/limit";
import { NextResponse } from "next/server";
import { alertSuperAdmin } from "@/server/mail";
import {
  createAccountWithBusiness,
  createSessionToken,
  hashPasswordAsync,
  safeEqual,
  sessionCookie,
  signupOpen,
  superAdminExists,
} from "@/server/auth";
import { addAudit, findAccountByEmail, findAccountByPhone, saveAccount, setState, withTenant } from "@/server/store";
import { REGIONS } from "@/server/region";
import { toInternational } from "@/server/sms";
import { welcomeAccount } from "@/server/groupInvites";
import { recordReferral } from "@/server/referrals";

type RegisterBody = {
  name?: string;
  businessName?: string;
  showNameOnVouchers?: boolean;
  email?: string;
  password?: string;
  setupCode?: string;
  /** WhatsApp number, and "add me to the owners' group" (the join link is sent to it). */
  whatsapp?: string;
  phone?: string;
  /** Where the business is: its Mobile Money companies, currency, phone code and time zone follow it. */
  country?: string;
  joinGroup?: boolean;
  /** Referral code of the business that sent them (from the ?ref= link). */
  ref?: string;
};

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function fail(message: string, status = 400) {
  return NextResponse.json({ message }, { status });
}

// Creates an account AND the business it owns, then signs the person in.
//  - The very first sign-up on a fresh installation becomes the SUPER ADMIN (it needs the
//    server's HOTSPOTPRO_SETUP_CODE if one is set, so nobody can claim a new site before you).
//  - After that, anyone may register a business of their own (their data is completely separate)
//    while the super admin keeps sign-up switched on.
export async function POST(request: Request) {
  const ip = clientIp(request);
  // Phone networks put many people behind one address, so tries (typing mistakes count) are plenty and new accounts fewer.
  const TEN_MINUTES = 10 * 60_000;
  if (limited(`register|${ip}`, 60, TEN_MINUTES) || atLimit(`registered|${ip}`, 20, TEN_MINUTES)) return fail("Too many attempts. Wait a few minutes and try again.", 429);

  let first = !superAdminExists();
  if (!signupOpen()) {
    return fail("New sign-ups are switched off on this site. Ask the administrator for an account.", 403);
  }

  const body = (await request.json().catch(() => ({}))) as RegisterBody;
  const name = (body.name ?? "").trim();
  const businessName = String(body.businessName ?? "").replace(/[<>]/g, "").trim().slice(0, 60);
  const email = (body.email ?? "").trim().toLowerCase();
  const password = body.password ?? "";

  const required = process.env.HOTSPOTPRO_SETUP_CODE;
  if (first && required && !safeEqual(body.setupCode ?? "", required)) {
    return fail("The setup code is not correct. It is the HOTSPOTPRO_SETUP_CODE set on the server.", 403);
  }
  const place = REGIONS.find((r) => r.country === body.country);
  if (body.country && !place) return fail("Choose your country.");
  const typed = String(body.phone ?? body.whatsapp ?? "").replace(/[^0-9+]/g, "").slice(0, 16);
  // Texts to the owner go out from the platform's own country, so a number from elsewhere keeps its country code.
  const phone = place && place.country !== "Ghana" && typed.replace(/[^0-9]/g, "").length >= 7 ? `+${toInternational(typed, place.dialCode)}`.slice(0, 16) : typed;
  if (name.length < 2) return fail("Enter your full name.");
  const hasPhone = phone.replace(/[^0-9]/g, "").length >= 9;
  if (!email) return fail("Enter your email.");
  if (phone && !hasPhone) return fail("That phone number looks too short.");
  if (!EMAIL.test(email)) return fail("That email does not look right.");
  if (hasPhone && findAccountByPhone(phone)) return fail("An account with this phone number already exists. Sign in instead.", 409);
  if (password.length < 8) return fail("The password must be at least 8 characters.");
  if (password.length > 200) return fail("That password is too long.");
  if (email && findAccountByEmail(email)) return fail("An account with this email already exists. Sign in instead.", 409);

  const passwordHash = await hashPasswordAsync(password);
  // Meanwhile the same person may have pressed the button again, or somebody else was first.
  if (findAccountByEmail(email) || (hasPhone && findAccountByPhone(phone))) return fail("An account with this email or phone number already exists. Sign in instead.", 409);
  if (first && superAdminExists()) first = false;
  limited(`registered|${ip}`, 20, TEN_MINUTES);
  const account = createAccountWithBusiness({ email, phone: hasPhone ? phone : undefined, password, passwordHash, name, businessName, role: first ? "superadmin" : "admin" });
  // Signing up also signs them in.
  saveAccount({ ...account, lastLoginAt: new Date().toISOString() });
  if (place && account.tenantId) withTenant(account.tenantId, () => setState("region", { country: place.country }, `admin:${account.id}`));
  // The company name from sign-up is the business name on the dashboard and, if they ticked it, on printed vouchers.
  if (businessName && account.tenantId) {
    withTenant(account.tenantId, () =>
      setState("branding", { businessName, showNameOnVouchers: body.showNameOnVouchers !== false }, `admin:${account.id}`),
    );
  }
  const referrer = !first && body.ref ? recordReferral(account.tenantId, body.ref) : null;
  if (referrer) addAudit({ type: "referral", text: `${businessName || name} signed up with a referral link`, tenantId: referrer.id, actor: email || phone, ip });
  const welcomed = first
    ? { sms: false, email: false }
    : await welcomeAccount("owner", { phone: hasPhone && body.joinGroup !== false ? phone : "", email, name, business: businessName || name }).catch(() => ({ sms: false, email: false }));
  console.log(`[auth] ${first ? "SUPER ADMIN" : "business"} account created: ${email || phone}`);
  addAudit({
    type: first ? "super-admin-created" : "signup",
    text: first ? `${email || phone} created the super admin account` : `${email || phone} registered the business "${businessName || name}"`,
    tenantId: account.tenantId,
    actor: email || phone,
    ip,
  });

  if (!first) void alertSuperAdmin(businessName || name, name, email, phone, referrer?.name ?? null);
  const response = NextResponse.json({ success: true, role: "admin", super: first, name, email, emailSent: welcomed.email, groupInviteSent: welcomed.sms });
  response.cookies.set(sessionCookie(createSessionToken({ sub: account.id, role: "admin", email: email || phone, tid: account.tenantId, sup: first || undefined })));
  return response;
}
