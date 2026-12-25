// "Voucher on a new phone" (New features → voucher-move): a one-phone voucher moves to another phone when it is
// clear that the same customer asks:
//  - they logged out on the phone that had it (the router says the customer did, not that the phone went quiet);
//  - they type the move code shown on that phone after login, or the phone number given with the voucher or its payment;
//  - the business allowed it (Active Users → the customer → Allow another phone).
// Anyone else who only knows the voucher code is still refused, as before. A voucher moves at most MAX_MOVES times,
// so it cannot be passed around; the business can start that count again.

import crypto from "node:crypto";
import { deriveKey } from "./auth";
import { featuresFor } from "./features";
import { limited } from "./limit";
import { mergeLoyalty } from "./loyalty";
import { deviceRule, findPackageByName, list, logActivity, normalizeMac, updateVoucher, type Vch } from "./packages";
import { allPayments, currentTenantId, queueJob } from "./store";

export const MAX_MOVES = 3;
const PROVED_MS = 10 * 60_000;
const LOGGED_OUT_MS = 30 * 86_400_000;
const ALLOWED_MS = 24 * 3_600_000;

export const voucherMoveOn = () => featuresFor(currentTenantId()).includes("voucher-move");

/** A voucher for one phone, started, and held by a phone. "Swap" and several-phone vouchers have their own rules. */
export const oneHolder = (v: Vch) => !!normalizeMac(v.boundMac) && !!v.activatedAtMs && v.status !== "Expired" && !v.hold && deviceRule(findPackageByName(v.packageName), v.devices).mode === "first";
export const canMove = (v: Vch) => voucherMoveOn() && oneHolder(v) && (v.moves ?? 0) < MAX_MOVES;
/** Another phone may take it now. */
export const moveOpen = (v: Vch, now = Date.now()) => canMove(v) && (v.moveUntilMs ?? 0) > now;

/** Six digits, only right for this voucher on this phone: after a move the old phone's code is worthless. */
export function moveCode(v: Vch, mac = v.boundMac): string {
  const hash = crypto.createHmac("sha256", deriveKey("voucher-move")).update(`${currentTenantId()}|${v.code.toLowerCase()}|${normalizeMac(mac)}`).digest();
  return String(hash.readUInt32BE(0) % 1_000_000).padStart(6, "0");
}
/** The code to show on the phone that has the voucher (or is about to). Null: nothing to show. */
export function moveCodeFor(v: Vch, mac: string): string | null {
  const here = normalizeMac(mac);
  if (!here || !voucherMoveOn() || (v.moves ?? 0) >= MAX_MOVES || v.hold || deviceRule(findPackageByName(v.packageName), v.devices).mode !== "first") return null;
  const holder = normalizeMac(v.boundMac);
  return !holder || holder === here ? moveCode(v, here) : null;
}

const tail = (phone: unknown) => { const d = String(phone ?? "").replace(/\D/g, ""); return d.length >= 9 ? d.slice(-9) : ""; };

/** Is this the move code, or the phone number given with this voucher? Five tries an hour for each voucher. */
export function proveOwner(v: Vch, proof: string): "yes" | "no" | "wait" {
  if (limited(`move|${currentTenantId()}|${v.code.toLowerCase()}`, 5, 3_600_000)) return "wait";
  const digits = proof.replace(/\D/g, "");
  if (digits.length === 6 && crypto.timingSafeEqual(Buffer.from(digits), Buffer.from(moveCode(v)))) return "yes";
  const typed = tail(proof);
  if (!typed) return "no";
  const code = v.code.toLowerCase();
  const paid = allPayments().find((p) => p.status === "paid" && (p.voucherCode ?? "").toLowerCase() === code);
  return [v.redeemerPhone, paid?.phone, paid?.recipientPhone].some((p) => tail(p) === typed) ? "yes" : "no";
}

export const openMove = (v: Vch, now = Date.now()) => updateVoucher(v.code, { moveUntilMs: now + PROVED_MS });

/** The business lets another phone take it, within a day. */
export function allowMove(v: Vch, now = Date.now()) {
  updateVoucher(v.code, { moves: 0, moveUntilMs: now + ALLOWED_MS, moveAllowed: true });
}
export const stopMove = (v: Vch) => updateVoucher(v.code, { moveUntilMs: undefined, moveAllowed: undefined });
/** Allowed by the business, still to be used: it stays until another phone takes it, a day passes or it is taken back. */
const allowed = (v: Vch, now = Date.now()) => !!v.moveAllowed && moveOpen(v, now);

/** The router says a phone's session ended because the customer logged out. */
export function loggedOut(v: Vch, mac: string | undefined, now = Date.now()) {
  if (!allowed(v, now) && canMove(v) && normalizeMac(mac) === normalizeMac(v.boundMac)) updateVoucher(v.code, { moveUntilMs: now + LOGGED_OUT_MS, moveAllowed: undefined });
}

/** The phone that has it is back: a logout before no longer lets others in. */
export function stillHere(v: Vch) {
  if (v.moveUntilMs && !allowed(v)) stopMove(v);
}

/** The voucher is this phone's now. The old phone is signed out and cannot use it again. */
export function moveTo(v: Vch, mac: string, routerIp?: string | null) {
  const here = normalizeMac(mac);
  const old = normalizeMac(v.boundMac);
  if (!here || here === old) return;
  updateVoucher(v.code, { boundMac: here, moves: (v.moves ?? 0) + 1, moveUntilMs: undefined, moveAllowed: undefined });
  mergeLoyalty(old, here);
  const at = list<{ voucherUsername?: string; macAddress?: string; routerIp?: string }>("activeUsers")
    .find((r) => String(r?.voucherUsername ?? "").toLowerCase() === v.code.toLowerCase() && normalizeMac(r.macAddress) === old)?.routerIp ?? v.firstRouterIp ?? routerIp;
  const token = list<{ ip?: string; provisioningToken?: string }>("routers").find((r) => r?.ip === at)?.provisioningToken;
  // By its address only: the new phone may already be signing in with the same voucher.
  if (token && old) queueJob(token, `# hotspotpro-action:kick-user\n:do { /ip hotspot active remove [find where mac-address=${old}] } on-error={ }\n:do { /ip hotspot cookie remove [find where mac-address=${old}] } on-error={ }\n`, "server:voucher-move");
  logActivity(`Voucher ${v.code} moved to the customer's other phone.`, "Voucher", at ?? null, Date.now());
}
