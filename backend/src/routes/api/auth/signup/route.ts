import { NextResponse } from "next/server";
import { signupOpen, superAdminExists } from "@/server/auth";
import { siteUrl } from "@/server/installers";
import { clientIp, limited } from "@/server/limit";
import { phoneFrom } from "@/server/openAccount";
import { REGIONS } from "@/server/region";
import { addSignup, canSendTo, sendSignupLink } from "@/server/signups";
import { findAccountByEmail, findAccountByPhone, phoneTail } from "@/server/store";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const TEN_MINUTES = 10 * 60_000;
const fail = (message: string, status = 400) => NextResponse.json({ message }, { status });

// Sign up with an email or a phone number only. A link to choose the password goes there (email, or WhatsApp / SMS).
// While the platform has no email or SMS account yet, the link is given straight away, so sign-up still works.
//   POST { login, country?, ref?, next? } -> { sent: "email" | "WhatsApp" | "SMS", to } or { link }
export async function POST(request: Request) {
  if (limited(`signup|${clientIp(request)}`, 40, TEN_MINUTES)) return fail("Too many attempts. Wait a few minutes and try again.", 429);
  // The very first account becomes the super admin and is made with the full form (auth/register).
  if (!superAdminExists()) return fail("Create the first account of this site with the full form.", 409);
  if (!signupOpen()) return fail("New sign-ups are switched off on this site. Ask the administrator for an account.", 403);

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const typed = String(body.login ?? "").trim().slice(0, 200);
  const place = REGIONS.find((r) => r.country === body.country);
  const isEmail = typed.includes("@");
  const email = isEmail ? typed.toLowerCase() : "";
  if (!typed) return fail("Type your email or phone number.");
  if (isEmail ? !EMAIL.test(email) : /[^0-9+()\s.-]/.test(typed)) return fail(isEmail ? "That email does not look right." : "Type an email or a phone number.");
  const phone = isEmail ? "" : phoneFrom(typed, place);
  if (!isEmail && !phone) return fail("That phone number looks too short.");
  if (email ? findAccountByEmail(email) : findAccountByPhone(phone)) return fail(`An account with this ${email ? "email" : "phone number"} already exists. Sign in, or choose "Forgot password".`, 409);

  const who = { email, phone };
  const sends = canSendTo(who);
  // Nobody can be flooded with messages, and one bad day cannot use up all the SMS.
  if (sends && limited(`signup-to|${email || phoneTail(phone)}`, 3, TEN_MINUTES)) return fail("We have sent the link already. Look for it, or try again in ten minutes.", 429);
  if (sends && phone && limited("signup-texts", 300, 3600_000)) return fail("Too many people are signing up by phone right now. Use your email, or try again later.", 429);

  const next = String(body.next ?? "");
  const token = addSignup({ ...who, country: place?.country, ref: String(body.ref ?? "").trim().slice(0, 32) || undefined, next: /^\/(?![/\\])[^\s\\]{0,300}$/.test(next) ? next : undefined });
  const path = `/set-password?t=${token}`;
  if (!sends) return NextResponse.json({ link: path });
  const sent = await sendSignupLink(who, `${siteUrl(request)}${path}`);
  if (!sent) return fail(email ? "We could not send an email there. Check the address, or use your phone number." : "We could not send a message to that number. Check it, or use your email.", 502);
  return NextResponse.json({ sent, to: email || phone });
}
