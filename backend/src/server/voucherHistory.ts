// What was added to one voucher since it was made: each extension, renewal, top-up and change of package, and how
// much of the original time and data, and of each addition, was used, lost and is left (Voucher details).

import type { Session } from "./auth";
import { list } from "./packages";
import { staffOf } from "./staff";
import { onlineSeconds } from "./voucherBalance";

export type Change = {
  at: number;
  /** bought: the customer paid for more themselves (auto: it renewed by itself). */
  kind: "extend" | "data" | "renew" | "bought" | "package"; auto?: true;
  /** What it gave, in seconds and bytes. */
  seconds?: number; bytes?: number;
  /** Time counted from the first sign-in: when it would have ended, and when it ends since. */
  was?: number; ends?: number;
  /** Used up to then: seconds online (only for time that counts while online), and bytes. */
  spent?: number; bytesUsed?: number;
  /** Added before this one, from the time additions were not written down yet. */
  hadSeconds?: number; hadBytes?: number;
  /** The package before a change of package, or the one that was bought. */
  packageName?: string;
  by?: string;
  /** The voucher that was added, or the sale of this renewal: a voucher of its own in the lists. */
  code?: string;
};
type Changed = { changes?: Change[]; extraSeconds?: number; extraBytes?: number };
const KEEP = 40;

/** The list with one more. The first one also remembers what had been added before it. */
export function withChange(v: Changed, change: Change): Change[] {
  const old = v.changes ?? [];
  const first = old.length ? {} : { ...(v.extraSeconds ? { hadSeconds: v.extraSeconds } : {}), ...(v.extraBytes ? { hadBytes: v.extraBytes } : {}) };
  const all = [...old, { ...change, ...first }];
  if (all.length <= KEEP) return all;
  // Very many: the oldest are counted with what was there before.
  const [gone, next, ...rest] = all;
  return [{ ...next, hadSeconds: (gone.hadSeconds ?? 0) + (gone.seconds ?? 0), hadBytes: (gone.hadBytes ?? 0) + (gone.bytes ?? 0) }, ...rest];
}

/** Who did it, as the business knows them. */
export function whoDid(session: Session): string {
  if (session.via) return "Installer";
  if (session.st) return staffOf(session)?.name || "System user";
  if (session.role === "admin") return "Owner";
  return list<{ id?: string; name?: string }>("agents").find((a) => a?.id === session.sub)?.name || "Agent";
}

type Share = { given: number; /** Null: when they were online is not recorded. */ used: number | null; lost: number | null; left: number };
export type HistoryRow = {
  kind: "original" | Change["kind"]; auto?: true; at: number | null; by?: string; packageName?: string;
  from: number | null; to: number | null;
  /** Time that was still left when this was added, in seconds. */
  before: number | null;
  time: Share | null; data: Share | null;
  /** The original also holds this much that was added before additions were written down. */
  hadSeconds?: number; hadBytes?: number;
  /** The voucher that was added, or the sale of this renewal. */
  code?: string;
};

/** What was used comes off the oldest first. A renewal closes what was before it: what was left of that is lost. */
function shares(parts: { given: number; closes: boolean; spent: number }[], used: number, over: boolean): Share[] {
  const starts = parts.flatMap((p, i) => (i === 0 || p.closes ? [i] : []));
  const out: Share[] = [];
  starts.forEach((start, g) => {
    const end = starts[g + 1] ?? parts.length, last = end === parts.length;
    let pool = Math.max(0, (last ? used : parts[end].spent) - (g ? parts[start].spent : 0));
    for (const p of parts.slice(start, end)) {
      const mine = Math.min(p.given, pool), spare = p.given - mine;
      pool -= mine;
      out.push({ given: p.given, used: mine, lost: last && !over ? 0 : spare, left: last && !over ? spare : 0 });
    }
  });
  return out;
}

export function voucherHistory(v: {
  now: number; limitBy: "days" | "data" | "both"; calendar: boolean; startedAt: number | null; endsAt: number | null; ended: boolean;
  packageSeconds: number; packageBytes: number | null; extraSeconds: number; extraBytes: number;
  usedBytes: number; countedSeconds: number; online: { from: number; to: number }[]; changes: Change[];
}): HistoryRow[] {
  const { changes, now } = v;
  const hadSeconds = changes.length ? changes[0].hadSeconds ?? 0 : v.extraSeconds, hadBytes = changes.length ? changes[0].hadBytes ?? 0 : v.extraBytes;
  if (!changes.length && !hadSeconds && !hadBytes) return [];
  const over = v.ended || (v.calendar && v.endsAt !== null && v.endsAt <= now);
  const row = (x: Partial<HistoryRow> & Pick<HistoryRow, "kind" | "at">): HistoryRow => ({ from: null, to: null, before: null, time: null, data: null, ...x });
  const rows = [
    row({ kind: "original", at: v.startedAt, ...(hadSeconds && v.limitBy !== "data" ? { hadSeconds } : {}), ...(hadBytes && v.packageBytes !== null ? { hadBytes } : {}) }),
    ...changes.map((c) => row({ kind: c.kind, at: c.at, ...(c.auto ? { auto: true as const } : {}), ...(c.by ? { by: c.by } : {}), ...(c.packageName ? { packageName: c.packageName } : {}), ...(c.code ? { code: c.code } : {}), before: c.was !== undefined ? Math.max(0, Math.round((c.was - c.at) / 1000)) : null })),
  ];

  // Time
  const timed = [{ row: rows[0], c: null as Change | null, given: v.packageSeconds + hadSeconds }, ...changes.flatMap((c, i) => (c.seconds ? [{ row: rows[i + 1], c: c as Change | null, given: c.seconds }] : []))];
  if (v.limitBy !== "data" && v.calendar) {
    // Each part has its own stretch of the calendar, one after the other.
    let cursor = v.startedAt ?? 0;
    const spans = timed.map(({ c, given }) => {
      const from = c?.was !== undefined ? Math.max(c.was, c.at) : cursor;
      cursor = c?.ends ?? from + given * 1000;
      return { from, to: cursor };
    });
    timed.forEach((t, i) => {
      if (v.startedAt === null) { t.row.time = { given: t.given, used: 0, lost: 0, left: t.given }; return; }
      const next = timed[i + 1], span = spans[i], end = v.endsAt ?? span.to;
      const to = Math.max(span.from, Math.min(end, next ? next.c!.was ?? span.to : end));
      // Ended by hand: what it would still have given is lost. Otherwise a change of package moved the end.
      const full = !next && v.ended ? Math.max(to, span.to) : to;
      const given = i === 0 && hadSeconds ? t.given : Math.round((full - span.from) / 1000);
      const left = over ? 0 : Math.min(given, Math.max(0, Math.round((to - Math.max(now, span.from)) / 1000)));
      const used = v.online.length ? Math.min(given - left, onlineSeconds(v.online, span.from - (i === 0 ? 60_000 : 0), Math.min(to, now))) : null;
      t.row.from = span.from; t.row.to = to;
      t.row.time = { given, used, left, lost: used === null ? null : given - left - used };
    });
  } else if (v.limitBy !== "data") {
    shares(timed.map((t) => ({ given: t.given, closes: t.c?.kind === "renew", spent: t.c?.spent ?? 0 })), v.countedSeconds, over).forEach((s, i) => { timed[i].row.time = s; });
  }

  // Data
  if (v.packageBytes !== null && v.limitBy !== "days") {
    const parts = [{ row: rows[0], c: null as Change | null, given: v.packageBytes + hadBytes }, ...changes.flatMap((c, i) => (c.bytes ? [{ row: rows[i + 1], c: c as Change | null, given: c.bytes }] : []))];
    shares(parts.map((p) => ({ given: p.given, closes: p.c?.kind === "renew", spent: p.c?.bytesUsed ?? 0 })), v.usedBytes, over).forEach((s, i) => { parts[i].row.data = s; });
  }
  return rows;
}
