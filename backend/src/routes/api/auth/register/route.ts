import { atLimit, clientIp, limited } from "@/server/limit";
import { NextResponse } from "next/server";
import { mailConfig } from "@/server/mail";
import { hashPasswordAsync, safeEqual, signupOpen, superAdminExists } from "@/server/auth";
import { openAccount, phoneFrom } from "@/server/openAccount";
import { findAccountByEmail, findAccountByPhone } from "@/server/store";
import { REGIONS } from "@/server/region";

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
//  - After that people sign up with an email or phone number and a link (auth/signup). This full form still
//    works while sign-up is on and the platform cannot send emails yet.
export async function POST(request: Request) {
  const ip = clientIp(request);
  // Phone networks put many people behind one address, so tries (typing mistakes count) are plenty and new accounts fewer.
  const TEN_MINUTES = 10 * 60_000;
  if (limited(`register|${ip}`, 60, TEN_MINUTES) || atLimit(`registered|${ip}`, 20, TEN_MINUTES)) return fail("Too many attempts. Wait a few minutes and try again.", 429);

  let first = !superAdminExists();
  if (!signupOpen()) {
    return fail("New sign-ups are switched off on this site. Ask the administrator for an account.", 403);
  }

  // Once emails can be sent, people prove their email or number first (auth/signup).
  if (!first && mailConfig().ready) return fail("Open the sign-up page again and type your email or phone number.", 409);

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
  const typed = String(body.phone ?? body.whatsapp ?? "").replace(/[^0-9+]/g, "");
  const phone = phoneFrom(typed, place);
  if (name.length < 2) return fail("Enter your full name.");
  const hasPhone = !!phone;
  if (!email) return fail("Enter your email.");
  if (typed && !hasPhone) return fail("That phone number looks too short.");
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
  return openAccount(request, { email, phone: hasPhone ? phone : "", passwordHash, ip, name, businessName, showNameOnVouchers: body.showNameOnVouchers, country: place?.country, ref: body.ref, joinGroup: body.joinGroup, first });
}
