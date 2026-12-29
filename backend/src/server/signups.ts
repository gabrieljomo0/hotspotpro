// Signing up with only an email or a phone number: a link to choose a password is sent there, and the account is
// opened when the password is saved. Nothing else is kept about somebody who never opens their link.

import { createHash } from "node:crypto";
import { newSetupToken, platformSms, platformSmsReady } from "./installers";
import { mailConfig, sendMail } from "./mail";
import { platformSettings, phoneTail, setPlatformSettings } from "./store";
import { sendWhatsApp, whatsappReady, whatsappSettings } from "./whatsappSend";

export const SIGNUP_HOURS = 24;
const MOST = 2000;
export type Signup = { /** The link's secret, hashed. */ hash: string; email: string; phone: string; country?: string; ref?: string; next?: string; expires: number };

const hashOf = (token: string) => createHash("sha256").update(token).digest("hex");
const waiting = () => (platformSettings().signups ?? []).filter((s) => s.expires > Date.now());
const same = (a: Pick<Signup, "email" | "phone">, b: Pick<Signup, "email" | "phone">) => (a.email ? a.email === b.email : !!a.phone && phoneTail(a.phone) === phoneTail(b.phone));

/** Remember a sign-up and give the secret for its link. */
export function addSignup(s: Omit<Signup, "hash" | "expires">): string {
  const token = newSetupToken();
  setPlatformSettings({ signups: [...waiting(), { ...s, hash: hashOf(token), expires: Date.now() + SIGNUP_HOURS * 3600_000 }].slice(-MOST) });
  return token;
}
export function signupByToken(token: string): Signup | null {
  if (token.length < 20) return null;
  const hash = hashOf(token);
  return waiting().find((s) => s.hash === hash) ?? null;
}
/** The account is open: every link sent to that email or number stops working. */
export function endSignup(done: Signup) {
  setPlatformSettings({ signups: waiting().filter((s) => !same(s, done)) });
}

/** Can a link reach this kind of sign-in name today? */
export const canSendTo = (s: Pick<Signup, "email">) => (s.email ? mailConfig().ready : platformSmsReady() || whatsappReady("signup"));

/** Send the link. Says how it went out, or null when it could not. */
export async function sendSignupLink(s: Pick<Signup, "email" | "phone">, link: string): Promise<"email" | "WhatsApp" | "SMS" | null> {
  if (s.email) {
    const ok = await sendMail(s.email, "Create your HotspotPro password",
      `Welcome to HotspotPro!\n\nOpen this link to create your password and start (it works for ${SIGNUP_HOURS} hours):\n${link}\n\nIf you did not ask for an account, ignore this email.\n`);
    return ok ? "email" : null;
  }
  const wa = whatsappReady("signup") && (await sendWhatsApp("signup", s.phone, { link })).ok;
  const sms = (!wa || whatsappSettings().alsoSms) && platformSmsReady() && (await platformSms(s.phone, `HotspotPro: create your password here (works for ${SIGNUP_HOURS} hours): ${link}`));
  return wa ? "WhatsApp" : sms ? "SMS" : null;
}
