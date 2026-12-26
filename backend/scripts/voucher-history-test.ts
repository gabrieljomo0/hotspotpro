// The original time of a voucher and each extension, renewal and top-up after it (voucherHistory.ts), and how far a
// Wi-Fi reaches (wifiReach.ts).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
process.env.HOTSPOTPRO_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hsp-history-"));
delete process.env.SUPABASE_URL;
let passed = 0, failed = 0;
const check = (name: string, ok: boolean, detail: unknown = "") => { if (ok) passed += 1; else failed += 1; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  ${JSON.stringify(detail)}`}`); };
globalThis.fetch = (async () => { throw new Error("no network in tests"); }) as typeof fetch;
const H = 3_600_000, D = 24 * H, GB = 1e9, h = (s?: number | null) => (s ?? NaN) / 3600;

(async () => {
  const s = await import("../src/server/store");
  const auth = await import("../src/server/auth");
  const { voucherHistory, withChange } = await import("../src/server/voucherHistory");
  const { findVoucher, lengthText } = await import("../src/server/packages");
  const { mergeForWrite } = await import("../src/server/access");
  const { pourIn } = await import("../src/server/runningOut");
  const { distanceOf, zoneOf } = await import("../src/server/wifiSignal");
  const { reaches } = await import("../src/server/wifiReach");
  const act = await import("../src/routes/api/customers/action/route");
  const many = await import("../src/routes/api/vouchers/action/route");
  const usage = await import("../src/routes/api/reports/voucher-usage/route");
  const signal = await import("../src/routes/api/reports/signal/route");

  // The sums
  const t0 = Date.UTC(2026, 11, 1);
  const base = { now: t0 + 30 * H, limitBy: "both" as const, calendar: true, startedAt: t0, endsAt: t0 + D, ended: false, packageSeconds: 86400, packageBytes: GB, extraSeconds: 0, extraBytes: 0, usedBytes: 0.4 * GB, countedSeconds: 0, online: [{ from: t0, to: t0 + 3 * H }, { from: t0 + 25 * H, to: t0 + 26 * H }], changes: [] };
  check("nothing added: no history", voucherHistory(base).length === 0);
  let r = voucherHistory({ ...base, endsAt: t0 + 51 * H, extraSeconds: 27 * 3600, changes: [{ at: t0 + 20 * H, kind: "extend", seconds: 27 * 3600, was: t0 + D, ends: t0 + 51 * H }] });
  check("the original day: 3 hours used, 21 lost, over", h(r[0].time?.given) === 24 && h(r[0].time?.used) === 3 && h(r[0].time?.lost) === 21 && r[0].time?.left === 0, r);
  check("the extension of 1 day 3 hours: 1 used, 5 lost, 21 left, 4 hours were still left before it", h(r[1].time?.given) === 27 && h(r[1].time?.used) === 1 && h(r[1].time?.lost) === 5 && h(r[1].time?.left) === 21 && h(r[1].before) === 4, r[1]);
  r = voucherHistory({ ...base, now: t0 + 60 * H, endsAt: t0 + 74 * H, extraSeconds: 86400, changes: [{ at: t0 + 50 * H, kind: "renew", seconds: 86400, was: t0 + D, ends: t0 + 74 * H, bytes: GB, bytesUsed: 0.3 * GB }] });
  check("renewed after it ended: the time between belongs to neither", h(r[0].time?.given) === 24 && h(r[1].time?.given) === 24 && h(r[1].time?.left) === 14 && h(r[1].time?.lost) === 10 && r[1].before === 0, r);
  check("the data of before is closed, the new data counts from zero", r[0].data?.used === 0.3 * GB && r[0].data.left === 0 && Math.round(r[1].data!.used! / 1e6) === 100 && Math.round(r[1].data!.left / 1e6) === 900, r);
  r = voucherHistory({ ...base, calendar: false, endsAt: null, countedSeconds: 30 * 3600, extraSeconds: 12 * 3600, changes: [{ at: t0 + 20 * H, kind: "extend", seconds: 12 * 3600, spent: 20 * 3600 }] });
  check("time that counts while online: the oldest is used first", h(r[0].time?.used) === 24 && r[0].time?.left === 0 && h(r[1].time?.used) === 6 && h(r[1].time?.left) === 6, r);
  r = voucherHistory({ ...base, now: t0 + 10 * H, endsAt: t0 + 10 * H, ended: true, extraSeconds: 3600 });
  check("added before this was written down: said on the original line", r.length === 1 && r[0].hadSeconds === 3600 && h(r[0].time?.given) === 25 && r[0].time?.left === 0, r);
  let list = withChange({ extraSeconds: 60 }, { at: 0, kind: "extend", seconds: 10 });
  for (let i = 1; i < 60; i += 1) list = withChange({ changes: list }, { at: i, kind: "extend", seconds: 10 });
  check("very many additions: 40 are kept, nothing gets lost from the sum", list.length === 40 && list[0].hadSeconds! + list.reduce((n, c) => n + c.seconds!, 0) === 660, list[0]);
  check("days and hours in words", lengthText(1620) === "1 day 3 hours" && lengthText(61) === "1 hour 1 minute" && lengthText(2880) === "2 days");

  // Through the real actions
  const now = Date.now();
  const t = s.createTenant({ name: "Shop", ownerAccountId: "o" });
  (s.currentDatabase() as { accounts: unknown[] }).accounts.push({ id: "o", email: "a@b.test", role: "admin", tenantId: t.id, passwordHash: "", createdAt: "" });
  await s.withTenant(t.id, async () => {
    s.setState("routers", [{ ip: "10.7.0.1", name: "Mast" }], "t");
    s.setState("agents", [{ id: "own", isDefault: true, status: "Active" }], "t");
    s.setState("packages", [{ id: "p", name: "Day", price: "5", status: "Active", durationValue: 1, durationUnit: "Days", fupValue: 1, fupUnit: "GB", limitBy: "both", countFrom: "signin" }], "t");
    const V = (code: string, x: Record<string, unknown> = {}) => ({ code, password: null, packageName: "Day", status: "Used", saleType: "Counter Sale", delivery: "Printed", agentId: "own", batchId: null, generatedAt: "", generatedAtMs: now - 3 * D, ...x });
    s.setState("vouchers", [V("RUN", { activatedAtMs: now - 20 * H, expiresAtMs: now + 4 * H }), V("OVER", { status: "Expired", activatedAtMs: now - 50 * H, expiresAtMs: now - 26 * H }), V("NEW", { status: "Available" }), V("BUY", { activatedAtMs: now - 20 * H, expiresAtMs: now + 4 * H })], "t");
    const cookie = (x: Record<string, unknown>) => ({ "content-type": "application/json", cookie: `${auth.SESSION_COOKIE}=${auth.createSessionToken({ email: "a@b.test", sub: "o", role: "admin", tid: t.id, ...x } as never)}` });
    const post = (route: { POST: (r: Request) => Promise<Response> }, body: unknown, x = {}) => route.POST(new Request("http://x.test/", { method: "POST", headers: cookie(x), body: JSON.stringify(body) }));
    const seen = async (code: string) => (await (await usage.GET(new Request(`http://x.test/?code=${code}`, { headers: cookie({}) }))).json()) as { history: ReturnType<typeof voucherHistory>; balance: { time: { given: number; left: number } } };

    check("extend by 1 day and 3 hours", (await post(act, { code: "RUN", action: "extend", minutes: 1620 })).status === 200 && Math.abs(findVoucher("RUN")!.expiresAtMs! - (now + 31 * H)) < 5000);
    let d = await seen("RUN");
    check("the details page has the original and the extension, by the owner", d.history.map((x) => x.kind).join() === "original,extend" && d.history[1].by === "Owner" && h(d.history[1].time?.given) === 27 && Math.round(h(d.history[1].before)) === 4, d.history);
    check("the lines add up to the total", d.history.reduce((n, x) => n + x.time!.given, 0) === d.balance.time.given && Math.abs(d.history.reduce((n, x) => n + x.time!.left, 0) - d.balance.time.left) <= 1, d);
    await post(act, { code: "OVER", action: "renew" });
    d = await seen("OVER");
    check("a renewal is written down, the first day stays as it was", d.history[1].kind === "renew" && Math.round(h(d.history[1].time?.left)) === 24 && h(d.history[0].time?.given) === 24 && d.history[0].time?.left === 0, d.history);
    await post(many, { codes: ["NEW"], action: "extend", minutes: 90 });
    d = await seen("NEW");
    check("extended before anyone used it", d.history[1].kind === "extend" && h(d.history[1].time?.left) === 1.5 && h(d.history[0].time?.left) === 24 && d.history[0].at === null, d.history);
    check("bought more online", pourIn("BUY", s.getState("packages")!.value instanceof Array ? (s.getState("packages")!.value as never[])[0] : (null as never)) && (await seen("BUY")).history[1].kind === "bought");
    const rows = s.getState("vouchers")!.value as Record<string, unknown>[];
    const saved = mergeForWrite(auth.sessionFromRequest(new Request("http://x.test/", { headers: cookie({}) }))!, "vouchers", rows.map(({ changes: _c, ...v }) => v), rows) as { code: string; changes?: unknown[] }[];
    check("a screen that saves an older copy does not wipe it", saved.find((v) => v.code === "RUN")?.changes?.length === 1, saved);

    // How far it reaches
    check("not set: as before", distanceOf(-80, "2").about === 32 && distanceOf(-65, "2").about === 10, distanceOf(-80, "2"));
    const far = distanceOf(-88, "2", 300), mid = distanceOf(-75, "2", 300);
    check("an access point that reaches 300 m: a weak phone is about 300 m away, a fair one much nearer", far.about === 300 && zoneOf(far.about) === "beyond" && mid.about > 40 && mid.about < 120 && far.from < far.about && far.to > far.about, [far, mid]);
    check("never farther than it can reach by much", distanceOf(-99, "2", 300).about <= 360 && distanceOf(-99, "5", 1000).to <= 1500);
    check("weaker is never nearer", [60, 100, 300, 1000].every((m) => [-40, -50, -60, -70, -80, -90].every((x, i, a) => i === 0 || distanceOf(x, "5", m).about >= distanceOf(a[i - 1], "5", m).about)));
    check("the owner sets it for one access point", (await post(signal, { router: "10.7.0.1", ap: "Tower", reach: 300 })).status === 200 && reaches()("10.7.0.1", "Tower") === 300 && reaches()("10.7.0.1", "") === undefined);
    check("back to the usual", (await post(signal, { router: "10.7.0.1", ap: "Tower", reach: 60 })).status === 200 && reaches()("10.7.0.1", "Tower") === undefined);
    check("not another router, not any number, not an agent", (await post(signal, { router: "10.9.9.9", ap: "", reach: 300 })).status === 404 && (await post(signal, { router: "10.7.0.1", ap: "", reach: 7 })).status === 400 && (await post(signal, { router: "10.7.0.1", ap: "", reach: 300 }, { role: "agent", sub: "own" })).status === 401);
  });
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
