// Time or data about to finish: the warning, Top up on the same voucher, and auto renew. No real payment, text or router.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
process.env.HOTSPOTPRO_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hsp-low-"));
process.env.HOTSPOTPRO_PAYMENTS_SANDBOX = "1";
delete process.env.SUPABASE_URL;
let passed = 0, failed = 0;
const check = (name: string, ok: boolean, detail: unknown = "") => { if (ok) passed += 1; else failed += 1; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  ${String(JSON.stringify(detail)).slice(0, 900)}`}`); };
const texts: string[] = [];
globalThis.fetch = (async (u: unknown, init?: { body?: string }) => { texts.push(new URL(String(u)).searchParams.get("content") ?? init?.body ?? ""); return new Response("ok"); }) as typeof fetch;

(async () => {
  const s = await import("../src/server/store");
  const auth = await import("../src/server/auth");
  const f = await import("../src/server/features");
  const { decide } = await import("../src/server/radius");
  const { findVoucher, list } = await import("../src/server/packages");
  const { markPaid, markFailed } = await import("../src/server/purchase");
  const { mergeForWrite } = await import("../src/server/access");
  const { isSale } = await import("../src/server/saleRecords");
  const low = await import("../src/server/runningOut");
  const page = await import("../src/routes/api/portal/running-out/route");
  const buy = await import("../src/routes/api/portal/purchase/route");
  const conf = await import("../src/routes/api/running-out/route");
  const M = 60_000, H = 60 * M, now = Date.now(), RT = "tokentokentoken1";
  const t = s.createTenant({ name: "Shop", ownerAccountId: "o" });
  const mac = (n: number) => `AA:BB:CC:00:00:0${n}`;
  await s.withTenant(t.id, async () => {
    const V = (code: string, n: number, x: Record<string, unknown> = {}) => ({ code, password: null, packageName: "Day", status: "Used", delivery: "Online", saleType: "Online", usedByCustomerId: null, redeemerPhone: null, agentId: "", batchId: null, generatedAt: "", generatedAtMs: now - 24 * H, usedAtMs: now - 24 * H, activatedAtMs: now - 23 * H, lastSeenMs: now, boundMac: mac(n), firstRouterIp: "10.0.0.1", ...x });
    const P = (name: string, x: Record<string, unknown> = {}) => ({ id: name, name, price: "5", durationValue: 1, durationUnit: "Days", downloadMbps: 5, uploadMbps: 5, fupValue: null, fupUnit: "GB", status: "Active", ...x });
    s.setState("packages", [P("Day"), P("Week", { durationUnit: "Weeks", price: "20" }), P("Fast", { downloadMbps: 50 }), P("Both", { fupValue: 1, limitBy: "both" }), P("Data", { fupValue: 1, limitBy: "data" })], "t");
    s.setState("routers", [{ ip: "10.0.0.1", name: "R", loginMode: "cloud", provisioningToken: RT, liveUsers: ["SOON", "LATER", "BYTES", "AUTO", "LAZY"] }], "t");
    s.setState("vouchers", [
      V("SOON", 1, { expiresAtMs: now + 8 * M }), V("LATER", 2, { expiresAtMs: now + 5 * H }), V("BYTES", 3, { packageName: "Data", bytesUsed: 0.95e9 }),
      V("AUTO", 4, { expiresAtMs: now + 9 * M }), V("LAZY", 5, { expiresAtMs: now + 9 * M }), V("AWAY", 6, { expiresAtMs: now + 5 * M }), V("DONE", 7, { packageName: "Both", expiresAtMs: now - H, bytesUsed: 1.2e9, status: "Expired" }),
    ], "t");
    const jobs = () => s.jobsFor(RT).filter((j) => j.by === "server:running-out");
    const ask = async (b: Record<string, unknown>) => (await (await page.POST(new Request("http://x.test/", { method: "POST", headers: { "content-type": "application/json", "x-hsp-rt": RT }, body: JSON.stringify(b) }))).json()) as { ok?: boolean; message?: string; view: null | { code: string; low: string | null; finished: boolean; packages: { id: string }[]; autoRenew: { on: boolean; phone: string | null } | null; waiting: { auto: boolean } | null } };
    const pay = async (b: Record<string, unknown>) => { const r = await buy.POST(new Request("http://x.test/", { method: "POST", headers: { "content-type": "application/json", "x-hsp-rt": RT }, body: JSON.stringify({ phone: "0240000123", ...b }) })); return { status: r.status, body: (await r.json()) as { reference: string; message?: string } }; };
    const v = (c: string) => findVoucher(c)!;
    const near = (a: number | undefined, b: number, by = 5000) => Math.abs((a ?? 0) - b) < by;

    // --- hidden until released
    await low.checkRunningOut(now);
    check("nothing happens before the feature is released", jobs().length === 0 && (await ask({ code: "SOON" })).view === null);
    check("and a top up is refused then", (await pay({ packageId: "Day", topUp: { code: "SOON" } })).status === 404);
    f.setFeatureTenants("running-out", [t.id]);

    // --- the warning
    await low.checkRunningOut(now);
    const all = jobs().map((j) => j.script).join("\n");
    check("little time and little data: the page opens on those phones", all.includes(mac(1)) && all.includes(mac(3)), all);
    check("not for someone with hours left or not online", !all.includes(mac(2)) && !all.includes(mac(6)));
    check("the phone is put back online by the router itself", /:execute script=\{ :delay 60s; .*active login user="SOON" password="SOON" mac-address=AA:BB:CC:00:00:01/.test(all) && all.indexOf(":execute") < all.indexOf("active remove"), all);
    check("every line is balanced", all.split("\n").every((l) => (l.match(/[{]/g) ?? []).length === (l.match(/[}]/g) ?? []).length && (l.match(/\[/g) ?? []).length === (l.match(/\]/g) ?? []).length && (l.match(/"/g) ?? []).length % 2 === 0));
    const n = jobs().length;
    await low.checkRunningOut(now + M);
    check("told once only", jobs().length === n, jobs().length);
    check("no text unless the business wants it", texts.length === 0, texts);

    // --- the customer's page
    let r = await ask({ mac: mac(1) });
    check("the login page knows the phone, and does not give the whole code", r.view?.low === "time" && !JSON.stringify(r).includes("SOON"), r);
    check("same kind of package only: not another speed, not data", r.view?.packages.map((p) => p.id).join() === "Day,Week", r.view?.packages);
    check("plenty left: no warning", (await ask({ code: "LATER" })).view?.low === null);
    check("an unknown phone gets nothing", (await ask({ mac: "AA:AA:AA:AA:AA:AA" })).view === null);
    check("Continue: the router lets the phone in", (await ask({ mac: mac(1), action: "continue" })).ok === true && s.jobsFor(RT).some((j) => j.by === "server:let-in" && j.script.includes('user="SOON"')));

    // --- top up
    check("a package of another kind is refused", (await pay({ packageId: "Fast", topUp: { code: "SOON" } })).status === 400);
    let p = await pay({ packageId: "Day", topUp: { mac: mac(1) } });
    check("nothing is added before it is paid", near(v("SOON").expiresAtMs, now + 8 * M), p);
    markPaid(p.body.reference); markPaid(p.body.reference);
    check("paid: a day more on the same voucher, once", near(v("SOON").expiresAtMs, now + 24 * H + 8 * M) && v("SOON").extraSeconds === 86_400, v("SOON"));
    const sale = list<Record<string, unknown>>("vouchers").find((x) => x.addedTo === "SOON")!;
    check("it is counted as a sale of its own, and that record cannot be used to sign in", !!sale && isSale(sale) && sale.soldPrice === 5 && !decide(findVoucher(String(sale.code)), () => true, mac(9)).ok, sale);
    check("the buyer is not told a new code", s.getPayment(p.body.reference)?.log.some((l) => /Added to voucher SOON/.test(l.text)) === true);
    p = await pay({ packageId: "Both", topUp: { mac: mac(7) } });
    markPaid(p.body.reference);
    const d = decide(v("DONE"), () => true, mac(7));
    check("one that had finished: the whole time and data again", d.ok && near(d.seconds * 1000, 24 * H, 10_000) && d.bytesLeft === 1e9, d);

    // --- auto renew
    check("auto renew needs a number that paid before", !!(await ask({ code: "AUTO", action: "auto", on: true })).message);
    const first = async (code: string) => { const x = await pay({ packageId: "Day", topUp: { code }, autoRenew: "true" }); markPaid(x.body.reference); s.setState("vouchers", list<{ code: string }>("vouchers").map((y) => (y.code === code ? { ...y, expiresAtMs: now + 9 * M } : y)), "t"); return x.body.reference; };
    await first("AUTO"); await first("LAZY");
    r = await ask({ code: "AUTO" });
    check("ticked when paying: it is on, with only the end of the number", r.view?.autoRenew?.on === true && r.view.autoRenew.phone === "•••123", r.view);
    await low.checkRunningOut(now + 2 * M);
    const auto = (code: string) => s.allPayments().filter((x) => x.auto && x.topUpFor === code);
    check("about to finish: a prompt to that number, for the same package", auto("AUTO").length === 1 && auto("AUTO")[0].phone === "0240000123" && auto("AUTO")[0].packageId === "Day" && auto("AUTO")[0].status === "pending", auto("AUTO"));
    check("nothing is added until it is approved", near(v("AUTO").expiresAtMs, now + 9 * M));
    await low.checkRunningOut(now + 3 * M);
    check("no second prompt meanwhile", auto("AUTO").length === 1 && (await ask({ code: "AUTO" })).view?.waiting?.auto === true);
    markPaid(auto("AUTO")[0].id);
    check("approved: it carries on, and stays on for next time", near(v("AUTO").expiresAtMs, now + 24 * H + 9 * M) && !!v("AUTO").autoRenew, v("AUTO"));
    await low.checkRunningOut(now + 4 * M);
    check("no prompt while there is a day left", auto("AUTO").length === 1);
    markFailed(auto("LAZY")[0].id, "declined");
    await low.checkRunningOut(now + 5 * M);
    check("declined: not asked again at once", auto("LAZY").length === 1);
    await low.checkRunningOut(now + 10 * M);
    check("finished: asked once more", auto("LAZY").length === 2, auto("LAZY").length);
    markFailed(auto("LAZY")[1].id, "declined");
    await low.checkRunningOut(now + 11 * M); await low.checkRunningOut(now + 12 * M);
    check("then auto renew goes off and nobody is asked again", auto("LAZY").length === 2 && !v("LAZY").autoRenew, v("LAZY"));
    await ask({ code: "AUTO", action: "auto", on: false });
    check("the customer can switch it off", !v("AUTO").autoRenew);

    // --- the dashboard cannot forge or undo it, and settings
    const mine = { email: "a@b.test", tid: t.id, sub: "o", role: "admin" };
    const saved = mergeForWrite(mine as never, "vouchers", list<Record<string, unknown>>("vouchers").map((x) => ({ ...x, lowTold: undefined, addedTo: undefined })), s.getState("vouchers")!.value) as { addedTo?: string; lowTold?: string }[];
    check("an old tab does not undo it", saved.some((x) => x.addedTo === "SOON") && saved.some((x) => x.lowTold), saved);
    const set = (b: unknown, x: Record<string, unknown> = {}) => conf.PUT(new Request("http://x.test/", { method: "PUT", headers: { "content-type": "application/json", cookie: `${auth.SESSION_COOKIE}=${auth.createSessionToken({ ...mine, ...x } as never)}` }, body: JSON.stringify(b) }));
    check("an agent cannot change the settings", (await set({ enabled: false }, { sub: "ama", role: "agent" })).status === 403);
    await set({ minutes: 30, megabytes: -5, openPage: false, sms: true });
    const now2 = low.runningOutSettings();
    check("the owner's settings are kept, wrong ones are not", now2.minutes === 30 && now2.megabytes === 100 && !now2.openPage && now2.sms && now2.enabled, now2);
    s.setState("smsSettings", { enabled: true, gateway: "hubtel", creds: { hubtel: { username: "u", apiSecret: "x", clientId: "u", clientSecret: "x" } } }, "t");
    texts.length = 0;
    s.setState("vouchers", list<{ code: string }>("vouchers").map((y) => (y.code === "SOON" ? { ...y, expiresAtMs: now + 40 * M } : y)), "t");
    const before = jobs().length;
    await low.checkRunningOut(now + 15 * M); await new Promise((x) => setTimeout(x, 30));
    check("by text, when that is on: what is left and where to top up; no page", texts.some((x) => /about to finish, 25 min left\. Top up: https:\/\/\S+\/portal\/status\?rt=\S+#u=SOON/.test(x)) && jobs().length === before, texts);
    await set({ autoRenew: false });
    check("auto renew off for the business", (await ask({ code: "SOON" })).view?.autoRenew === null);
  });
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
