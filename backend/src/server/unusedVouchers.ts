// Vouchers that were made but never used for 3 months. The owner is told on the dashboard, in the bell and by
// SMS how many there are and when they will be deleted. They press Keep and nothing happens for another
// 3 months; otherwise they go to the Trash on that day (from where they can still be put back for 7 days).

import { ringOwner } from "./bellAlerts";
import { list, logActivity, type Vch } from "./packages";
import { platformSms } from "./installers";
import { ownSmsReady, sendSms, toInternational } from "./sms";
import { region } from "./region";
import { currentTenantId, getState, getTenant, listAccounts, setState } from "./store";

const DAY_MS = 86_400_000;
export const UNUSED_MS = 90 * DAY_MS;
export const NOTICE_MS = 14 * DAY_MS;
const LOOK_EVERY_MS = 3600_000;
const KEY = "unusedVouchers";

export type UnusedNotice = {
  /** Vouchers the notice is about now. 0: no notice. */
  count: number;
  noticedAtMs?: number;
  deleteAtMs?: number;
  /** The owner chose Keep: vouchers older than this moment count from here. */
  keptAtMs?: number;
};

const saved = (): UnusedNotice => {
  const v = getState(KEY)?.value;
  return v && typeof v === "object" && !Array.isArray(v) ? (v as UnusedNotice) : { count: 0 };
};

/** Made at least 3 months before `at` and never used, sold by hand, paused or blocked. */
function unusedAt(at: number, keptAtMs = 0): Vch[] {
  return list<Vch>("vouchers").filter(
    (v) => !!v?.code && v.status === "Available" && !v.activatedAtMs && !v.usedAtMs && !v.soldByHandMs && !v.hold && v.generatedAtMs > 0 && at - Math.max(v.generatedAtMs, v.generatedAtMs < keptAtMs ? keptAtMs : 0) >= UNUSED_MS,
  );
}

const number = (n: number) => n.toLocaleString("en-US");
const words = (n: number) => `${number(n)} voucher${n === 1 ? "" : "s"}`;
const day = (ms: number) => new Date(ms).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: region().timezone });

function toTrash(gone: Vch[], now: number) {
  const codes = new Set(gone.map((v) => v.code.toLowerCase()));
  // Trash first, then the live list, so a voucher is never lost in between.
  setState("voucherTrash", [{ id: `vt-${now}-unused`, kind: "vouchers", label: `${words(gone.length)} not used for 3 months`, trashedAtMs: now, vouchers: gone }, ...list<Record<string, unknown>>("voucherTrash")], "server");
  setState("vouchers", list<Vch>("vouchers").filter((v) => !codes.has(String(v?.code).toLowerCase())), "server");
}

/** The notice is about the vouchers that were 3 months old when it was given; younger ones get their own later. */
const covered = (n: UnusedNotice) => unusedAt(n.noticedAtMs!, n.keptAtMs);

const lastLook = new Map<string, number>();

/** Hourly for each business. `force`: now (tests). */
export function checkUnusedVouchers(now = Date.now(), force = false) {
  const tenant = currentTenantId() ?? "";
  if (!force && now - (lastLook.get(tenant) ?? 0) < LOOK_EVERY_MS) return;
  lastLook.set(tenant, now);
  const n = saved();
  if (n.noticedAtMs && n.deleteAtMs) {
    const rows = covered(n);
    if (!rows.length) setState(KEY, { count: 0, keptAtMs: n.keptAtMs }, "server");
    else if (now >= n.deleteAtMs) {
      toTrash(rows, now);
      setState(KEY, { count: 0, keptAtMs: n.keptAtMs }, "server");
      logActivity(`Deleted ${words(rows.length)} not used for 3 months. In the Trash for 7 days.`, "Voucher", null, now);
      ringOwner("unusedVouchers", `${words(rows.length)} not used for 3 months ${rows.length === 1 ? "was" : "were"} deleted. You can put ${rows.length === 1 ? "it" : "them"} back from the Trash for 7 days.`, now);
    } else if (rows.length !== n.count) setState(KEY, { ...n, count: rows.length }, "server");
    return;
  }
  const old = unusedAt(now, n.keptAtMs);
  if (!old.length) return;
  const deleteAtMs = now + NOTICE_MS;
  setState(KEY, { ...n, count: old.length, noticedAtMs: now, deleteAtMs }, "server");
  ringOwner("unusedVouchers", `${words(old.length)} not used for 3 months will be deleted on ${day(deleteAtMs)}. Press Keep on the dashboard if you still need ${old.length === 1 ? "it" : "them"}.`, now);
  const business = getTenant(tenant);
  const owner = listAccounts().find((a) => a.id === business?.ownerAccountId);
  const phone = owner?.phone || owner?.whatsapp || "";
  if (phone) {
    const text = `HotspotPro: ${business?.name ?? "Your business"} has ${words(old.length)} not used for 3 months. ${old.length === 1 ? "It" : "They"} will be deleted on ${day(deleteAtMs)}. To keep ${old.length === 1 ? "it" : "them"}, open your dashboard and press Keep.`;
    void (async () => { if (!ownSmsReady() || !(await sendSms(phone, text)).ok) await platformSms(`+${toInternational(phone)}`, text); })()
      .catch((error) => console.warn("[unused vouchers] not texted:", error instanceof Error ? error.message : error));
  }
}

/** The owner's answer. Returns how many vouchers it was about. */
export function answerUnused(action: "keep" | "delete", now = Date.now()): number {
  const n = saved();
  if (!n.noticedAtMs) return 0;
  const rows = covered(n);
  if (action === "delete") {
    if (rows.length) toTrash(rows, now);
    setState(KEY, { count: 0, keptAtMs: n.keptAtMs }, "server");
  } else setState(KEY, { count: 0, keptAtMs: now }, "server");
  if (rows.length) logActivity(action === "keep" ? `Kept ${words(rows.length)} not used for 3 months.` : `Deleted ${words(rows.length)} not used for 3 months. In the Trash for 7 days.`, "Voucher", null, now);
  return rows.length;
}
