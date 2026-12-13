// "Swap" vouchers (package device mode "switch"): one device at a time.
//
//  - While the device that has the voucher is online, no other device can use it.
//  - Once that device is offline, another device may log in and the voucher moves to it.
//  - A device that lost the voucher this way is told to enter a new voucher; it cannot take it back.
//
// The server decides this when a phone signs in (portal check and RADIUS). The router keeps the
// "one at a time" part itself (shared-users=1) and clears the old device's login cookie when the
// voucher moves, so the old phone meets the login page instead of logging itself back in.

import { list, normalizeMac, updateVoucher, type Vch } from "./packages";
import { openSessions } from "./radius";

/** Online-device rows the dashboard keeps from router check-ins and RADIUS. */
type ActiveRow = { voucherUsername?: string; macAddress?: string; status?: string; lastSeenMs?: number };

const RECENT_MS = 10 * 60 * 1000;

export const SWAP_IN_USE = "This voucher is being used on another device right now. Try again when it is offline.";
export const SWAP_MOVED = "Another device is now using this voucher. Please enter a new voucher.";

function oldMacs(voucher: Vch): string[] {
  return (voucher.swapOldMacs ?? []).map((m) => normalizeMac(m)).filter(Boolean);
}

/** True when the device that holds the voucher is online now. */
export function holderOnline(voucher: Vch, now = Date.now()): boolean {
  const holder = normalizeMac(voucher.boundMac);
  if (!holder) return false;
  const code = voucher.code.toLowerCase();
  if (openSessions(voucher.code, now).some((s) => normalizeMac(s.callingStation) === holder)) return true;
  return list<ActiveRow>("activeUsers").some(
    (row) =>
      String(row.voucherUsername || "").toLowerCase() === code &&
      normalizeMac(row.macAddress) === holder &&
      row.status !== "Offline" &&
      (typeof row.lastSeenMs !== "number" || now - row.lastSeenMs < RECENT_MS),
  );
}

/** Why this device may not use the voucher now, or null when it may. */
export function swapRefusal(voucher: Vch, mac: string | undefined, now = Date.now()): string | null {
  const here = normalizeMac(mac);
  const holder = normalizeMac(voucher.boundMac);
  if (!here || !holder || here === holder) return null;
  if (oldMacs(voucher).includes(here)) return SWAP_MOVED;
  if (holderOnline(voucher, now)) return SWAP_IN_USE;
  return null;
}

/** The voucher moves to this device; the device that had it can no longer take it back. */
export function swapTakeOver(voucher: Vch, mac: string | undefined) {
  const here = normalizeMac(mac);
  const holder = normalizeMac(voucher.boundMac);
  if (!here || here === holder) return;
  const previous = holder ? [...oldMacs(voucher).filter((m) => m !== holder), holder].slice(-20) : oldMacs(voucher);
  updateVoucher(voucher.code, { boundMac: mac, swapOldMacs: previous });
}
