// What a whole batch gave, what was used of it, what was lost and what is left: the sum of its vouchers, each worked
// out as on its own page (voucherBalance.ts). A voucher nobody has used yet still has everything.

import { findPackageByName, list, slowSpeed, voucherBytes, voucherLimitBy, voucherSeconds, voucherUsesCalendar, type Pkg, type Vch } from "./packages";
import { allSessions, allVoucherSpells } from "./store";
import { voucherBalance } from "./voucherBalance";

export type Amount = { given: number; used: number; lost: number; left: number; /** In vouchers nobody has used yet. */ unused: number; /** Passed, but not recorded whether they were online. */ unknown: number; /** Vouchers with this limit. */ vouchers: number };
export type BatchBalance = {
  vouchers: number; unused: number; inUse: number; finished: number;
  time: Amount; data: Amount;
  /** Vouchers without a data limit, or without a time limit: only what was used is known. */
  openData: { used: number; vouchers: number }; openTime: { online: number; vouchers: number };
  /** Vouchers whose package was deleted: what they gave is not known. */
  skipped: number;
};
const amount = (): Amount => ({ given: 0, used: 0, lost: 0, left: 0, unused: 0, unknown: 0, vouchers: 0 });
export const emptyBalance = (): BatchBalance => ({ vouchers: 0, unused: 0, inUse: 0, finished: 0, time: amount(), data: amount(), openData: { used: 0, vouchers: 0 }, openTime: { online: 0, vouchers: 0 }, skipped: 0 });

const NONE = "";
/** By batch id ("" = in no batch). */
export function batchBalances(vouchers: Vch[], now = Date.now()): Map<string, BatchBalance> {
  const wanted = new Set(vouchers.map((v) => v.code.toLowerCase()));
  const sessions = new Map<string, { online: { from: number; to: number }[]; seconds: number; bytes: number }>();
  const of = (code: string) => { let s = sessions.get(code); if (!s) sessions.set(code, (s = { online: [], seconds: 0, bytes: 0 })); return s; };
  for (const s of allSessions()) {
    const code = s.username.toLowerCase();
    if (!wanted.has(code)) continue;
    const row = of(code);
    row.seconds += Number(s.seconds) || 0;
    if (s.simulated) continue;
    row.bytes += (Number(s.bytesIn) || 0) + (Number(s.bytesOut) || 0);
    const seen = Date.parse(s.stoppedAt ?? s.updatedAt);
    row.online.push({ from: Date.parse(s.startedAt), to: !s.stoppedAt && now - seen < 3 * 60_000 ? now : seen });
  }
  for (const [code, spells] of Object.entries(allVoucherSpells())) if (wanted.has(code)) for (const sp of spells) {
    const seen = sp.off ?? sp.seen ?? sp.on;
    of(code).online.push({ from: sp.on, to: sp.off === undefined && now - seen < 3 * 60_000 ? now : seen });
  }
  const packages = new Map<string, Pkg | null>();
  const packageOf = (name: string) => { if (!packages.has(name)) packages.set(name, findPackageByName(name)); return packages.get(name)!; };
  const out = new Map<string, BatchBalance>();
  for (const raw of vouchers) {
    const id = (raw as { batchId?: string | null }).batchId ?? NONE;
    let sum = out.get(id);
    if (!sum) out.set(id, (sum = emptyBalance()));
    sum.vouchers += 1;
    const pkg = packageOf(raw.packageName);
    if (!pkg) { sum.skipped += 1; continue; }
    const v = { ...raw, limitBy: raw.limitBy ?? pkg.limitBy, countFrom: raw.countFrom ?? pkg.countFrom } as Vch;
    const limitBy = voucherLimitBy(v), calendar = voucherUsesCalendar(v);
    const s = sessions.get(v.code.toLowerCase());
    const started = v.activatedAtMs ?? null;
    const ended = v.status === "Expired";
    const usedBytes = Math.max(v.bytesUsed ?? 0, s?.bytes ?? 0);
    const b = voucherBalance({
      now, limitBy, calendar, startedAt: started, endsAt: v.expiresAtMs ?? null, ended,
      givenSeconds: voucherSeconds(v, pkg), givenBytes: limitBy === "days" ? null : voucherBytes(v, pkg),
      usedBytes, countedSeconds: Math.max(v.secondsUsed ?? 0, s?.seconds ?? 0), online: s?.online ?? [],
    });
    const spent = (b.time && b.time.left <= 0) || (b.data.given !== null && (b.data.left ?? 0) <= 0 && !slowSpeed(v, pkg));
    const fresh = !started && !ended && v.status === "Available";
    if (fresh) sum.unused += 1; else if (ended || spent) sum.finished += 1; else sum.inUse += 1;
    if (b.time) {
      const t = sum.time;
      t.vouchers += 1; t.given += b.time.given; t.used += b.time.used; t.left += b.time.left;
      // Used before online times were kept: the clock ran, but who was online is not known.
      if (b.online === null) t.unknown += b.time.lost; else t.lost += b.time.lost;
      if (fresh) t.unused += b.time.left;
    } else { sum.openTime.vouchers += 1; sum.openTime.online += b.online ?? 0; }
    if (b.data.given !== null) {
      const d = sum.data;
      d.vouchers += 1; d.given += b.data.given; d.used += Math.min(b.data.used, b.data.given); d.lost += b.data.lost; d.left += b.data.left ?? 0;
      if (fresh) d.unused += b.data.left ?? 0;
    } else { sum.openData.vouchers += 1; sum.openData.used += b.data.used; }
  }
  return out;
}

export const allVouchers = () => list<Vch>("vouchers").filter((v) => v && typeof v.code === "string");
