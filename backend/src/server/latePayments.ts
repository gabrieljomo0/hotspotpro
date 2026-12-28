// Money paid to the platform (subscription bills, internet provider bills, shop orders, courses) by someone who closed the
// page before we could see it, when Paystack's own message did not reach us either: asked about again for a day.

import { paystackEnabled, unsettledBills, verifyPayment } from "./billing";
import { payStatus } from "./ispSubscriptions";
import { verifyCoursePayment } from "./learning";
import { verifyOrderPayment } from "./shop";
import { listTenants, platformSettings } from "./store";

const MIN_MS = 2 * 60_000, MAX_MS = 24 * 3600_000;
const open = (at: string, now: number) => { const age = now - Date.parse(at); return age > MIN_MS && age < MAX_MS; };
let running = false;

export async function recoverPlatformPayments(now = Date.now()) {
  if (running || !paystackEnabled()) return;
  running = true;
  try {
    const ask: (() => Promise<unknown>)[] = [];
    for (const t of listTenants()) for (const q of unsettledBills(t.id)) if (open(q.at, now)) ask.push(() => verifyPayment(t.id, q.reference));
    for (const s of platformSettings().ispSubs ?? []) for (const p of s.pending ?? []) if (open(p.at, now)) ask.push(() => payStatus(s.id, p.reference));
    // Every try is asked about: an earlier prompt may be the one that was approved.
    for (const o of platformSettings().shopOrders ?? []) if (o.payment && o.payment.method !== "transfer" && o.payment.status !== "paid" && open(o.payment.startedAt ?? o.updatedAt ?? o.createdAt, now)) for (const r of [o.payment.method === "online" ? o.payment.reference : undefined, ...(o.payment.tried ?? [])]) if (r) ask.push(() => verifyOrderPayment(o.id, r));
    for (const e of platformSettings().enrolments ?? []) if (e.status === "pending" && open(e.startedAt ?? e.createdAt, now)) for (const r of [e.reference, ...(e.tried ?? [])]) if (r) ask.push(() => verifyCoursePayment(e.learnerId, r));
    for (const run of ask.slice(0, 60)) await run().catch(() => undefined);
  } finally {
    running = false;
  }
}

export function startLatePayments() {
  setInterval(() => void recoverPlatformPayments(), 10 * 60_000).unref();
}
