// A customer's time or data is about to finish (or just did). Every minute, for the people online:
//   - with auto renew on, the payment prompt goes to their phone, and once they approve it the same voucher carries on
//   - otherwise they are warned: the router opens the login page on their phone, which shows what is left with
//     Top up and Buy more; and by text when the business wants that
// A website cannot put a pop-up over other apps on a phone, but every phone opens the login page by itself when
// the router asks it to sign in. So the router signs the phone out once and, if the customer does nothing, signs
// it in again by itself after a minute, without waiting for this server.

import { withChange } from "./voucherHistory";
import { featuresFor } from "./features";
import { letIn, onlineCodes, phonesOf, routerOf } from "./letIn";
import { countPurchase } from "./loyalty";
import {
  deviceRule, findPackageByName, findVoucher, list, logActivity, normalizeMac, oneDay, packageBytes, packageSeconds, priceOf, routerAllowsPackage, updateVoucher,
  voucherAllowedOnRouter, slowSpeed, voucherBytes, voucherCountFrom, voucherLimitBy, voucherSeconds, voucherUsesCalendar, type Pkg, type Vch,
} from "./packages";
import { payCountry, paymentMode } from "./payments";
import { portalOrigin } from "./provision";
import { createPurchase, refreshPending } from "./purchase";
import { sendSms } from "./sms";
import { usedBytes, usedSeconds } from "./radius";
import { senderNameFor } from "./senderName";
import { SITE_ADDRESS } from "./siteAddress";
import { allPayments, currentTenantId, getPayment, getState, queueJob, setState, type PaymentRecord } from "./store";

const KEY = "runningOut";
const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR, MB = 1_000_000;
/** The phone is put back online after this, when the customer did nothing. */
const BACK_AFTER_S = 60;
/** One that finished is still offered on the login page for this long. */
const REMEMBER_MS = 3 * DAY;

export type RunningOutSettings = {
  enabled: boolean;
  /** Warn when this much is left, but never before three quarters is used. */
  minutes: number; megabytes: number;
  /** Open the login page on the phone. */
  openPage: boolean;
  /** Text the number they paid with. */
  sms: boolean;
  /** Customers may choose auto renew. */
  autoRenew: boolean;
};
export const DEFAULTS: RunningOutSettings = { enabled: true, minutes: 10, megabytes: 100, openPage: true, sms: false, autoRenew: true };

export function runningOutSettings(): RunningOutSettings {
  const v = getState(KEY)?.value;
  return { ...DEFAULTS, ...(v && typeof v === "object" && !Array.isArray(v) ? (v as Partial<RunningOutSettings>) : {}) };
}
export function saveRunningOut(input: Partial<Record<keyof RunningOutSettings, unknown>>): RunningOutSettings {
  const now = runningOutSettings();
  const on = (k: "enabled" | "openPage" | "sms" | "autoRenew") => (typeof input[k] === "boolean" ? (input[k] as boolean) : now[k]);
  const num = (k: "minutes" | "megabytes", max: number) => { const n = Math.round(Number(input[k] ?? now[k])); return n >= 1 && n <= max ? n : now[k]; };
  const next = { enabled: on("enabled"), minutes: num("minutes", 1440), megabytes: num("megabytes", 10_000), openPage: on("openPage"), sms: on("sms"), autoRenew: on("autoRenew") };
  setState(KEY, next, "server");
  return next;
}
export const runningOutOn = () => featuresFor(currentTenantId()).includes("running-out") && runningOutSettings().enabled;
/** Auto renew needs a way to pay that sends a prompt to the phone. */
export const autoRenewOn = (routerIp?: string | null) => {
  if (!runningOutOn() || !runningOutSettings().autoRenew) return false;
  const mode = paymentMode(routerIp);
  return mode !== "off" && payCountry(mode)?.flow !== "transfer";
};

export type Left = {
  durationSeconds: number; dataCapBytes: number | null; bytesUsed: number; bytesLeft: number | null;
  secondsLeft: number | null; endsAtMs: number | null; finished: boolean;
};

/** What is left of a voucher now. */
export function voucherLeft(v: Vch, pkg: Pkg, now = Date.now()): Left {
  const limitBy = voucherLimitBy(v), calendar = voucherUsesCalendar(v);
  const durationSeconds = voucherSeconds(v, pkg);
  const dataCapBytes = limitBy === "days" ? null : voucherBytes(v, pkg);
  const bytesUsed = Math.round(Math.max(usedBytes(v.code), v.bytesUsed ?? 0));
  const bytesLeft = dataCapBytes === null ? null : Math.max(0, dataCapBytes - bytesUsed);
  // Time: a calendar voucher ends at a fixed moment; a "while online" voucher spends its time only
  // while connected; a data-only voucher has no clock.
  let secondsLeft: number | null = null, endsAtMs: number | null = null;
  if (limitBy !== "data") {
    if (calendar) {
      endsAtMs = v.expiresAtMs ?? (v.activatedAtMs ? v.activatedAtMs + durationSeconds * 1000 : now + durationSeconds * 1000);
      secondsLeft = Math.max(0, Math.floor((endsAtMs - now) / 1000));
    } else secondsLeft = Math.max(0, durationSeconds - usedSeconds(v));
  }
  const finished = v.status === "Expired" || (secondsLeft !== null && secondsLeft <= 0 && !!v.activatedAtMs) || (bytesLeft !== null && bytesLeft <= 0 && !slowSpeed(v, pkg));
  return { durationSeconds, dataCapBytes, bytesUsed, bytesLeft, secondsLeft, endsAtMs, finished };
}

/** Little left? "key" is the same until time or data is added, so nobody is told twice about the same end. */
export function lowOf(v: Vch, left: Left, s = runningOutSettings()): { by: "time" | "data"; key: string } | null {
  if (!v.activatedAtMs) return null;
  const key = `${Math.round((v.expiresAtMs ?? 0) / 1000)}|${left.durationSeconds}|${left.dataCapBytes ?? ""}`;
  if (left.secondsLeft !== null && left.secondsLeft <= Math.min(s.minutes * 60, left.durationSeconds / 4)) return { by: "time", key };
  if (left.bytesLeft !== null && left.dataCapBytes && left.bytesLeft <= Math.min(s.megabytes * MB, left.dataCapBytes / 4)) return { by: "data", key };
  return null;
}

/** Packages that can be added to this voucher: its own, and others with the same kind of limits, speed and devices. */
export function topUpPackages(v: Vch, routerIp: string | null): Pkg[] {
  const own = findPackageByName(v.packageName);
  if (!own) return [];
  const kind = (p: Pkg) => JSON.stringify([voucherLimitBy({ packageName: p.name }), voucherCountFrom({ packageName: p.name }), packageBytes(p) === null, p.downloadMbps, p.uploadMbps, p.slowAfterMbps || 0, deviceRule(p).mode, deviceRule(p).devices]);
  const mine = kind(own);
  // A voucher with rules of its own (set when it was made) only takes its own package.
  const special = voucherLimitBy(v) !== voucherLimitBy({ packageName: own.name }) || voucherCountFrom(v) !== voucherCountFrom({ packageName: own.name }) || (v.devices ?? deviceRule(own).devices) !== deviceRule(own).devices;
  return list<Pkg>("packages").filter((p) => routerAllowsPackage(p, routerIp) && priceOf(p) > 0 && (p.name === own.name || (!special && kind(p) === mine))).sort((a, b) => Number(b.name === own.name) - Number(a.name === own.name) || priceOf(a) - priceOf(b));
}

/** Money for more on this voucher arrived: its time and data go up, also when it had just run out, and the phone is let in. */
export function pourIn(code: string, pkg: Pkg, now = Date.now(), auto = false, given: { seconds?: number; bytes?: number | null; letIn?: boolean; /** The voucher this comes from, or the sale of it. */ from?: string } = {}): boolean {
  const v = findVoucher(code);
  const own = v ? findPackageByName(v.packageName) : null;
  if (!v || !own || v.addedTo) return false;
  const left = voucherLeft(v, own, now);
  const seconds = given.seconds ?? packageSeconds(pkg), bytes = given.bytes === undefined ? packageBytes(pkg) : given.bytes;
  const calendar = voucherUsesCalendar(v), byData = voucherLimitBy(v) === "data";
  const ends = calendar && v.activatedAtMs ? Math.max(now, left.endsAtMs ?? now) + seconds * 1000 : undefined;
  updateVoucher(v.code, {
    changes: withChange(v, {
      at: now, kind: "bought", packageName: pkg.name, bytesUsed: left.bytesUsed, ...(auto ? { auto: true as const } : {}), ...(given.from ? { code: given.from } : {}),
      ...(byData ? {} : { seconds }), ...(ends ? { was: left.endsAtMs ?? now, ends } : calendar || byData ? {} : { spent: usedSeconds(v) }),
      ...(left.dataCapBytes !== null && bytes ? { bytes } : {}),
    }),
    ...(byData ? {} : { extraSeconds: (v.extraSeconds ?? 0) + seconds + (calendar ? 0 : Math.max(0, usedSeconds(v) - left.durationSeconds)) }),
    ...(ends ? { expiresAtMs: ends } : {}),
    ...(left.dataCapBytes !== null && bytes ? { extraBytes: (v.extraBytes ?? 0) + bytes + Math.max(0, left.bytesUsed - left.dataCapBytes) } : {}),
    ...(v.status === "Expired" ? { status: "Used" as const } : {}),
  });
  if (given.letIn !== false) letIn(v.code, now);
  return true;
}

/** Called once for each payment that added to a voucher. */
export function toppedUp(payment: PaymentRecord, code: string, saleCode: string, now = Date.now()) {
  const v = findVoucher(code);
  if (!v) return;
  if (payment.autoRenew) updateVoucher(v.code, { autoRenew: { ref: payment.id } });
  countPurchase(saleCode, v.boundMac, payment.routerIp, now);
  logActivity(`${payment.packageName} bought online and added to voucher ${v.code}${payment.auto ? " (auto renew)" : ""}.`, "Voucher", payment.routerIp, now);
}

/** Auto renew on or off, by whoever holds the voucher. On only when it was paid online before: that number gets the prompt. */
export function setAutoRenew(v: Vch, on: boolean): boolean {
  if (!on) { if (v.autoRenew) updateVoucher(v.code, { autoRenew: undefined }); return true; }
  const last = lastPaid(v);
  if (!last) return false;
  updateVoucher(v.code, { autoRenew: { ref: last.id } });
  return true;
}

/** The last online payment by the voucher's own user. */
function lastPaid(v: Vch): PaymentRecord | null {
  const code = v.code.toLowerCase();
  return allPayments().filter((p) => p.status === "paid" && p.buyerType === "self" && ((p.topUpFor ?? p.voucherCode ?? "").toLowerCase() === code)).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] ?? null;
}

const minutes = (s: number) => (s >= 7200 ? `${Math.round(s / 3600)} hours` : `${Math.max(1, Math.round(s / 60))} min`);
const amount = (b: number) => (b >= 1000 * MB ? `${Math.round(b / (100 * MB)) / 10} GB` : `${Math.max(1, Math.round(b / MB))} MB`);
export const leftWords = (left: Left, by: "time" | "data") => (by === "time" ? minutes(left.secondsLeft ?? 0) : amount(left.bytesLeft ?? 0));

/** RouterOS: the login page opens on these phones; after a minute they are back online by themselves. */
export function openPageLines(user: string, password: string, macs: string[]): string[] {
  const q = (s: string) => `"${s.replace(/[\\"$\r\n]/g, "")}"`;
  const lines: string[] = [];
  // Written first, so that whatever happens next the phone comes back.
  const back = macs.map((mac) => `:do { :if ([:len [/ip hotspot active find where mac-address=${mac}]] = 0) do={ :foreach h in=[/ip hotspot host find where mac-address=${mac}] do={ :local hpI [/ip hotspot host get $h address]; /ip hotspot active login user=${q(user)} password=${q(password)} mac-address=${mac} ip=$hpI } } } on-error={ }`);
  lines.push(`:do { :execute script={ :delay ${BACK_AFTER_S}s; ${back.join("; ")} } } on-error={ }`);
  for (const mac of macs) {
    // Without the cookie: with it the router would sign the phone in again at once and no page would open.
    lines.push(`:do { /ip hotspot cookie remove [find where mac-address=${mac}] } on-error={ }`);
    lines.push(`:do { /ip hotspot active remove [find where mac-address=${mac}] } on-error={ }`);
    lines.push(`:do { :foreach hpW in={"/interface wifi";"/interface wifiwave2";"/interface wireless"} do={ :do { :local f [:parse ($hpW . " registration-table remove [find where mac-address=${mac}]")]; $f } on-error={ } } } on-error={ }`);
  }
  return lines;
}

/** Tell one customer. Returns how it was done. */
function warn(v: Vch, left: Left, by: "time" | "data", s: RunningOutSettings): string[] {
  const done: string[] = [];
  const router = routerOf(v);
  if (s.openPage && router?.provisioningToken) {
    const macs = phonesOf(v);
    const name = v.code.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32);
    if (macs.length && queueJob(router.provisioningToken, `# hotspotpro-action:running-out\n${openPageLines(name, v.password || v.code, macs).join("\n")}\n`, "server:running-out").status === "queued") done.push("page");
  }
  if (s.sms) {
    // The business's own SMS (its account, or SMS it bought): only the code after paying is on the platform.
    const paidWith = lastPaid(v)?.phone, phone = paidWith || v.redeemerPhone;
    if (phone) {
      const link = router?.provisioningToken ? ` Top up: ${portalOrigin(SITE_ADDRESS)}/portal/status?rt=${router.provisioningToken}#u=${encodeURIComponent(v.code)}` : "";
      void sendSms(phone, `${senderNameFor(router?.ip)}: Your internet is about to finish, ${leftWords(left, by)} left.${link}`, paidWith ? { shownTo: "Online buyer" } : {}).catch(() => undefined);
      done.push("sms");
    }
  }
  return done;
}

const PROMPT_MS = 10 * MIN;

/**
 * Auto renew: one prompt when little is left and one more when it has finished. Nobody is charged without
 * approving it on their phone. Two prompts not approved: auto renew goes off, and the customer can switch it on again.
 */
async function renew(code: string, key: string, finished: boolean, now: number): Promise<boolean> {
  const v = findVoucher(code);
  const a = v?.autoRenew;
  if (!v || !a) return false;
  const paid = getPayment(a.ref);
  const router = routerOf(v);
  const pkg = paid ? topUpPackages(v, router?.ip ?? null).find((p) => p.id === paid.packageId) ?? topUpPackages(v, router?.ip ?? null).find((p) => p.name === v.packageName) : null;
  if (!paid || !pkg || !autoRenewOn(router?.ip)) return false;
  const tries = a.key === key ? a.tries ?? 0 : 0;
  if (tries > 0) {
    const last = a.pay ? getPayment(a.pay) : null;
    const fresh = last?.status === "pending" ? await refreshPending(last) : last;
    // Paid just now: the voucher has a new end, and this round is over.
    if (fresh?.status === "paid") return true;
    if (now - (a.at ?? 0) < PROMPT_MS && fresh?.status === "pending") return true;
    if (tries >= 2) {
      updateVoucher(v.code, { autoRenew: undefined });
      logActivity(`Auto renew of voucher ${v.code} went off: the payment was not approved.`, "Voucher", router?.ip, now);
      return false;
    }
    if (!finished) return true;
  }
  // Noted before the money is asked for: never two prompts for the same moment.
  updateVoucher(v.code, { autoRenew: { ref: a.ref, key, tries: tries + 1, at: now } });
  const r = await createPurchase({ packageId: pkg.id, phone: paid.phone, buyerType: "self", routerIp: router?.ip ?? paid.routerIp, origin: SITE_ADDRESS, method: paid.network, topUpFor: v.code, autoRenew: true, auto: true });
  const now2 = findVoucher(v.code)?.autoRenew;
  if (r.ok && now2 && now2.key === key) updateVoucher(v.code, { autoRenew: { ...now2, pay: r.payment.id } });
  // Telecel wants a code typed in: the page opens for that.
  return r.ok && !getPayment(r.payment.id)?.needsOtp;
}

const busy = new Set<string>();

/** Every minute, inside a business. */
export async function checkRunningOut(now = Date.now()) {
  const tenant = currentTenantId() ?? "";
  if (busy.has(tenant) || !runningOutOn()) return;
  busy.add(tenant);
  try {
    const s = runningOutSettings();
    const online = onlineCodes();
    // Auto renew also for one that ran out a moment ago, so not on the "online" list any more.
    const rows = list<Vch>("vouchers").filter((v) => v?.code && !v.hold && !v.addedTo && v.activatedAtMs && (online.has(v.code.toLowerCase()) || (v.autoRenew && now - Math.max(v.lastSeenMs ?? 0, v.activatedAtMs) < 2 * HOUR)));
    for (const v of rows) {
      const pkg = findPackageByName(v.packageName);
      if (!pkg) continue;
      const left = voucherLeft(v, pkg, now);
      const low = left.finished ? { by: "time" as const, key: `${Math.round((v.expiresAtMs ?? 0) / 1000)}|${left.durationSeconds}|${left.dataCapBytes ?? ""}` } : lowOf(v, left, s);
      if (!low) continue;
      if (v.autoRenew && (await renew(v.code, low.key, left.finished, now))) continue;
      // The router ends one that finished by itself, and the login page opens then anyway.
      if (left.finished || v.lowTold === low.key || !online.has(v.code.toLowerCase())) continue;
      updateVoucher(v.code, { lowTold: low.key });
      warn(findVoucher(v.code) ?? v, left, low.by, s);
    }
  } finally {
    busy.delete(tenant);
  }
}

/** The voucher of the phone asking: by its code, or by the phone's own address when it is tied to one phone. */
export function voucherAsking(input: { code?: unknown; mac?: unknown }, routerIp: string, now = Date.now()): Vch | null {
  const code = String(input.code ?? "").trim().slice(0, 64);
  const ok = (v: Vch | null) => (v && !v.addedTo && !v.hold && voucherAllowedOnRouter(v.batchId, v.packageName, routerIp) ? v : null);
  if (code) {
    // Added to another voucher: that one has the time and data now.
    const typed = findVoucher(code);
    return ok(typed?.addedTo ? findVoucher(typed.addedTo) : typed);
  }
  const mac = normalizeMac(String(input.mac ?? "").slice(0, 40));
  if (!mac) return null;
  const mine = list<Vch>("vouchers").filter((v) => v?.activatedAtMs && normalizeMac(v.boundMac) === mac && now - Math.max(v.lastSeenMs ?? 0, v.expiresAtMs ?? 0, v.activatedAtMs) < REMEMBER_MS);
  return ok(mine.sort((a, b) => (b.activatedAtMs ?? 0) - (a.activatedAtMs ?? 0))[0] ?? null);
}

/** What the pop-up on the customer's page needs. The full code is never given to someone who did not type it. */
export function customerView(v: Vch, routerIp: string, now = Date.now()) {
  const pkg = findPackageByName(v.packageName);
  if (!pkg || !runningOutOn()) return null;
  const left = voucherLeft(v, pkg, now);
  const low = left.finished ? null : lowOf(v, left);
  const payable = paymentMode(routerIp) !== "off";
  const waiting = allPayments().find((p) => p.status === "pending" && p.topUpFor === v.code && now - Date.parse(p.createdAt) < 30 * MIN);
  const paid = autoRenewOn(routerIp) ? lastPaid(v) : null;
  return {
    code: v.code.length > 4 ? `••${v.code.slice(-3)}` : "••", packageName: v.packageName,
    secondsLeft: left.secondsLeft, bytesLeft: left.bytesLeft, endsAtMs: left.endsAtMs, finished: left.finished,
    low: low?.by ?? null,
    packages: payable ? topUpPackages(v, routerIp).slice(0, 8).map((p) => ({ id: p.id, name: p.name, price: priceOf(p), gives: [voucherLimitBy({ packageName: p.name }) === "data" ? "" : oneDay(p.validity || `${p.durationValue} ${p.durationUnit}`), packageBytes(p) && voucherLimitBy({ packageName: p.name }) !== "days" ? amount(packageBytes(p)!) : ""].filter(Boolean).join(" · ") })) : [],
    waiting: waiting ? { reference: waiting.id, auto: waiting.auto === true, phone: `•••${waiting.phone.slice(-3)}` } : null,
    autoRenew: autoRenewOn(routerIp) ? { on: !!v.autoRenew, phone: paid ? `•••${paid.phone.slice(-3)}` : null } : null,
  };
}
