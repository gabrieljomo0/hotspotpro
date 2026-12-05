import { clientIp } from "@/server/limit";
import { NextResponse } from "next/server";
import {
  createAccountWithBusiness,
  createSessionToken,
  recordFailedAttempt,
  safeEqual,
  sessionCookie,
  signupOpen,
  superAdminExists,
  tooManyAttempts,
} from "@/server/auth";
import { sendWelcomeEmail } from "@/server/mail";
import crypto from "node:crypto";
import { hashPassword } from "@/server/auth";
import { addAudit, findAccountByEmail, findAccountByPhone, saveAccount, type AccountRecord } from "@/server/store";
import { inviteNewOwner } from "@/server/community";

type RegisterBody = {
  name?: string;
  businessName?: string;
  email?: string;
  password?: string;
  setupCode?: string;
  /** WhatsApp number, and "add me to the owners' group" (the join link is sent to it). */
  whatsapp?: string;
  phone?: string;
  joinGroup?: boolean;
  /** "installer": an installer account (sets up businesses for clients) instead of a business of your own. */
  accountType?: "owner" | "installer";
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
  const limiterKey = `register|${ip}`;
  if (tooManyAttempts(limiterKey)) return fail("Too many attempts. Wait a few minutes and try again.", 429);
  recordFailedAttempt(limiterKey); // every try counts

  const first = !superAdminExists();
  if (!signupOpen()) {
    return fail("New sign-ups are switched off on this site. Ask the administrator for an account.", 403);
  }

  const body = (await request.json().catch(() => ({}))) as RegisterBody;
  const name = (body.name ?? "").trim();
  const businessName = (body.businessName ?? "").trim();
  const email = (body.email ?? "").trim().toLowerCase();
  const password = body.password ?? "";

  const required = process.env.HOTSPOTPRO_SETUP_CODE;
  if (first && required && !safeEqual(body.setupCode ?? "", required)) {
    return fail("The setup code is not correct. It is the HOTSPOTPRO_SETUP_CODE set on the server.", 403);
  }
  const phone = String(body.phone ?? body.whatsapp ?? "").replace(/[^0-9+]/g, "").slice(0, 16);
  if (name.length < 2) return fail("Enter your full name.");
  const hasPhone = phone.replace(/[^0-9]/g, "").length >= 9;
  if (!hasPhone && !email) return fail("Enter your phone number (or an email).");
  if (phone && !hasPhone) return fail("That phone number looks too short.");
  if (email && !EMAIL.test(email)) return fail("That email does not look right. Leave it empty if you have none.");
  if (hasPhone && findAccountByPhone(phone)) return fail("An account with this phone number already exists. Sign in instead.", 409);
  if (password.length < 8) return fail("The password must be at least 8 characters.");
  if (password.length > 200) return fail("That password is too long.");
  if (email && findAccountByEmail(email)) return fail("An account with this email already exists. Sign in instead.", 409);

  if (body.accountType === "installer" && !first) {
    const id = `inst-${crypto.randomUUID().slice(0, 8)}`;
    const installer: AccountRecord = {
      id,
      email,
      passwordHash: hashPassword(password),
      role: "installer",
      tenantId: "",
      createdAt: new Date().toISOString(),
      name,
      ...(hasPhone ? { phone, whatsapp: phone } : {}),
    };
    saveAccount(installer);
    addAudit({ type: "installer-signup", text: `${email || phone} signed up as an installer`, tenantId: null, actor: email || phone, ip });
    const response = NextResponse.json({ success: true, role: "installer", installerId: id, name });
    response.cookies.set(sessionCookie(createSessionToken({ sub: id, role: "installer", email: email || phone, ins: true })));
    return response;
  }

  const account = createAccountWithBusiness({ email, phone: hasPhone ? phone : undefined, password, name, businessName, role: first ? "superadmin" : "admin" });
  const invited = !first && hasPhone && body.joinGroup !== false ? await inviteNewOwner(phone, name).catch(() => false) : false;
  console.log(`[auth] ${first ? "SUPER ADMIN" : "business"} account created: ${email || phone}`);
  addAudit({
    type: first ? "super-admin-created" : "signup",
    text: first ? `${email || phone} created the super admin account` : `${email || phone} registered the business "${businessName || name}"`,
    tenantId: account.tenantId,
    actor: email || phone,
    ip,
  });

  const emailSent = email ? await sendWelcomeEmail(email, name) : false;
  const response = NextResponse.json({ success: true, role: "admin", super: first, name, email, emailSent, groupInviteSent: invited });
  response.cookies.set(sessionCookie(createSessionToken({ sub: account.id, role: "admin", email: email || phone, tid: account.tenantId, sup: first || undefined })));
  return response;
}
