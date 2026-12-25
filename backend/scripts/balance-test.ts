// Time and data given, used, lost and left on one voucher (voucherBalance.ts).
import { onlineSeconds, voucherBalance } from "../src/server/voucherBalance";

let passed = 0, failed = 0;
const check = (name: string, ok: boolean, extra?: unknown) => { if (ok) passed += 1; else failed += 1; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  ${JSON.stringify(extra)}`}`); };
const H = 3_600_000, GB = 1e9, t0 = Date.UTC(2026, 11, 20, 8);
const base = { now: t0 + 10 * H, limitBy: "both" as const, calendar: true, startedAt: t0, endsAt: t0 + 24 * H, ended: false, givenSeconds: 86400, givenBytes: GB, usedBytes: 0.3 * GB, countedSeconds: 0, online: [{ from: t0, to: t0 + 2 * H }, { from: t0 + 5 * H, to: t0 + 6 * H }] };
const h = (s?: number) => (s ?? NaN) / 3600;

let b = voucherBalance(base);
check("a day, 10 hours in, online for 3: 7 lost, 14 left", h(b.time?.used) === 3 && h(b.time?.lost) === 7 && h(b.time?.left) === 14 && h(b.online ?? 0) === 3, b);
check("data while it runs: nothing lost yet", b.data.left === 0.7 * GB && b.data.lost === 0, b);
b = voucherBalance({ ...base, now: t0 + 30 * H, ended: true });
check("the day is over: 3 used, 21 lost, none left; unused data is lost", h(b.time?.used) === 3 && h(b.time?.lost) === 21 && b.time?.left === 0 && b.data.lost === 0.7 * GB && b.data.left === 0, b);
check("two phones, or two records of one visit, count once", onlineSeconds([{ from: 0, to: 10_000 }, { from: 5_000, to: 12_000 }, { from: 1_000, to: 2_000 }]) === 12);
b = voucherBalance({ ...base, givenSeconds: 2 * 86400, endsAt: t0 + 48 * H });
check("time added by the owner is part of what was given", h(b.time?.given) === 48 && h(b.time?.left) === 38 && h(b.time?.lost) === 7, b);
b = voucherBalance({ ...base, calendar: false, endsAt: null, countedSeconds: 3 * 3600 });
check("time that runs only while online: nothing is lost", b.time?.kind === "online" && h(b.time.used) === 3 && b.time.lost === 0 && h(b.time.left) === 21, b);
b = voucherBalance({ ...base, limitBy: "data", calendar: false, endsAt: null });
check("1 GB voucher: no time limit, but the time online is known", b.time === null && h(b.online ?? 0) === 3 && b.data.left === 0.7 * GB, b);
b = voucherBalance({ ...base, limitBy: "days", givenBytes: null });
check("days only: data used, no data limit", b.data.given === null && b.data.left === null && b.data.lost === 0 && b.data.used === 0.3 * GB, b);
b = voucherBalance({ ...base, online: [] });
check("used, but no record of when: not shown as lost by guesswork", b.online === null, b);
b = voucherBalance({ ...base, startedAt: null, endsAt: null, online: [], usedBytes: 0 });
check("not started: all of it is left", h(b.time?.left) === 24 && b.time?.lost === 0 && b.online === 0, b);
b = voucherBalance({ ...base, now: t0 + 30 * H, usedBytes: 1.2 * GB });
check("more data than given never goes below nothing", b.data.lost === 0 && b.data.left === 0, b);
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
