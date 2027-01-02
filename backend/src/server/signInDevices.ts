// "You signed in on a new phone or computer": an email to the person, so a stranger with their password is noticed.
//
// Every browser gets an id of its own (the hp_device cookie). The ones somebody has signed in on are kept, hashed,
// with their business. The first one is only remembered: a new account, or one from before this was here.

import { createHash, randomBytes } from "node:crypto";
import type { NextResponse } from "next/server";
import { DEVICE_COOKIE, describeDevice, signInTime } from "./agentSignIns";
import { deviceFromRequest, sessionCookie } from "./auth";
import { limited } from "./limit";
import { mailConfig, sendMail } from "./mail";
import { said } from "./ownerTexts";
import { region } from "./region";
import { siteAddress } from "./siteAddress";
import { getTenant, setSignInDevices, withTenant } from "./store";

const MOST = 20;
/** One person gets at most this many of these emails in a day. */
export const DAILY = 5;
export type Person = { id: string; tenantId: string; email?: string | null; name?: string | null };

const hashOf = (person: string, device: string) => createHash("sha256").update(`${person}|${device}`).digest("hex").slice(0, 24);

/** This browser was used before by one of these people. */
export function signedInBefore(request: Request, people: Person[]): boolean {
  const device = deviceFromRequest(request);
  return !!device && people.some((p) => !!p.tenantId && !!getTenant(p.tenantId)?.signInDevices?.[p.id]?.includes(hashOf(p.id, device)));
}

/**
 * Remember the browser of a sign-in that worked, and email the person when it is a new one.
 * `quiet`: they came through a link sent to them, so they know. Never fails or holds up the sign-in.
 */
export function noteSignIn(request: Request, response: NextResponse, person: Person, { quiet = false, device: given }: { quiet?: boolean; device?: string } = {}) {
  try {
    const device = given ?? deviceFromRequest(request) ?? `dev-${randomBytes(10).toString("hex")}`;
    response.cookies.set({ ...sessionCookie(device, 400 * 86_400), name: DEVICE_COOKIE });
    if (!person.tenantId) return;
    withTenant(person.tenantId, () => {
      const mine = getTenant(person.tenantId)?.signInDevices?.[person.id] ?? [], hash = hashOf(person.id, device);
      if (mine.includes(hash)) return;
      setSignInDevices(person.tenantId, person.id, [hash, ...mine].slice(0, MOST));
      if (quiet || !mine.length || !person.email?.includes("@") || !mailConfig().ready) return;
      if (limited(`new-device|${person.id}`, DAILY, 86_400_000)) return;
      const { deviceName, browser } = describeDevice(request.headers.get("user-agent") ?? "");
      const name = said(person.name, 40).split(" ")[0];
      void sendMail(person.email, "New sign-in to your HotspotPro account",
        `Hello${name ? ` ${name}` : ""},\n\nYour HotspotPro account was opened on a phone or computer we have not seen before.\n\nDevice: ${deviceName} (${browser})\nTime: ${signInTime()} (${region().timezone})\n\nIf this was you, there is nothing to do.\n\nIf it was not you, choose a new password now. Open this page and press "Forgot password":\n${siteAddress()}/login\n`);
    });
  } catch (error) {
    console.error("[new device]", error);
  }
}
