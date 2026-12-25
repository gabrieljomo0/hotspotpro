// What one voucher gave, what the customer used of it, what was lost and what is left (Voucher details).
//   time from the first sign-in: the clock runs also while they are offline. That offline time is lost.
//   time only while online:      nothing is lost by being offline; what is not used is still there.
//   data:                        lost only when the voucher ended before it was used.

export type Balance = {
  /** "clock": runs from the first sign-in. "online": runs only while connected. */
  time: { kind: "clock" | "online"; given: number; used: number; lost: number; left: number } | null;
  data: { given: number | null; used: number; lost: number; left: number | null };
  /** Seconds online in all. Null: it was used, but when it was online is not recorded. */
  online: number | null;
};

/** Seconds covered by at least one stretch: two phones at once, or two records of the same visit, count once. */
export function onlineSeconds(stretches: { from: number; to: number }[], start = -Infinity, end = Infinity): number {
  const parts = stretches.map((s) => ({ from: Math.max(s.from, start), to: Math.min(s.to, end) })).filter((s) => s.to > s.from).sort((a, b) => a.from - b.from);
  let total = 0, reach = -Infinity;
  for (const p of parts) {
    total += Math.max(0, p.to - Math.max(p.from, reach));
    reach = Math.max(reach, p.to);
  }
  return Math.round(total / 1000);
}

export function voucherBalance(v: {
  now: number; limitBy: "days" | "data" | "both"; calendar: boolean;
  startedAt: number | null; endsAt: number | null; ended: boolean;
  givenSeconds: number; givenBytes: number | null; usedBytes: number; countedSeconds: number;
  online: { from: number; to: number }[];
}): Balance {
  const over = v.ended || (v.calendar && v.endsAt !== null && v.endsAt <= v.now);
  const recorded = v.online.length > 0 || !v.startedAt;
  const seen = onlineSeconds(v.online);
  let time: Balance["time"] = null;
  if (v.limitBy !== "data") {
    const given = v.givenSeconds;
    if (v.calendar) {
      const left = over ? 0 : v.startedAt && v.endsAt ? Math.min(given, Math.round((v.endsAt - v.now) / 1000)) : given;
      const used = Math.min(given - left, onlineSeconds(v.online, v.startedAt ? v.startedAt - 60_000 : undefined, v.endsAt ?? undefined));
      time = { kind: "clock", given, used, left, lost: given - left - used };
    } else {
      const used = Math.min(given, v.countedSeconds);
      time = { kind: "online", given, used, lost: over ? given - used : 0, left: over ? 0 : given - used };
    }
  }
  const spare = v.givenBytes === null ? null : Math.max(0, v.givenBytes - v.usedBytes);
  return {
    time,
    data: { given: v.givenBytes, used: v.usedBytes, lost: over ? spare ?? 0 : 0, left: spare === null ? null : over ? 0 : spare },
    online: recorded ? Math.max(seen, v.calendar ? 0 : v.countedSeconds) : null,
  };
}
