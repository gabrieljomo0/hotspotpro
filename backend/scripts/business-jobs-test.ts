// The business side works without a dashboard open: clean-ups, stock and agent alerts; and package changes, switched-off
// sites, blocked phones, top-ups and voucher codes do what the screens say.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
process.env.HOTSPOTPRO_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hsp-jobs-"));
delete process.env.SUPABASE_URL;
let passed = 0, failed = 0;
const check = (name: string, ok: boolean, detail: unknown = "") => { if (ok) passed += 1; else failed += 1; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  ${JSON.stringify(detail)}`}`); };
globalThis.fetch = (async () => { throw new Error("no network in tests"); }) as typeof fetch;

(async () => {
  const s = await import("../src/server/store");
  const auth = await import("../src/server/auth");
  const clean = await import("../src/server/cleanup");
  const bell = await import("../src/server/bellAlerts");
  const pk = await import("../src/server/packages");
  const { mergeForWrite } = await import("../src/server/access");
  const { recordAgentSignIn, DEVICE_COOKIE } = await import("../src/server/agentSignIns");
  const { siteIsOff, controlScript } = await import("../src/server/control");
  const wallet = await import("../src/routes/api/agents/wallet/route");
  const customers = await import("../src/routes/api/customers/action/route");
  const cleanup = await import("../src/routes/api/cleanup/route");
  const D = 86_400_000, now = Date.now();
  const V = (code: string, x: Record<string, unknown> = {}) => ({ code, password: null, packageName: "Day", status: "Available", delivery: "Printed", saleType: "Counter Sale", usedByCustomerId: null, redeemerPhone: null, generatedAt: "", generatedAtMs: now - 60 * D, agentId: "own", batchId: "b1", ...x });
  type Row = Record<string, unknown> & { code: string };
  const t = s.createTenant({ name: "n", ownerAccountId: "o" });
  const token = (x: Record<string, unknown>) => auth.createSessionToken({ email: "a@b.test", tid: t.id, ...x } as Parameters<typeof auth.createSessionToken>[0]);
  const ask = (body: unknown, cookie: string) => new Request("http://x.test/", { method: "POST", headers: { "content-type": "application/json", cookie }, body: JSON.stringify(body) });
  const owner = `${auth.SESSION_COOKIE}=${token({ sub: "o", role: "admin" })}`;

  await s.withTenant(t.id, async () => {
    const get = <T = Row>(key: string) => (s.getState(key)?.value ?? []) as T[];
    const codes = () => get("vouchers").map((v) => v.code);
    const P = (name: string, durationValue: number, x: Record<string, unknown> = {}) => ({ id: name, name, price: "GH₵ 5", durationValue, durationUnit: "Days", downloadMbps: 5, uploadMbps: 5, fupValue: null, fupUnit: "GB", status: "Active", ...x });
    s.setState("packages", [P("Day", 1), P("Month", 30), P("Off", 9, { status: "Disabled" }), P("Small", 30, { limitBy: "data", fupValue: 1 })], "t");
    s.setState("routers", [{ ip: "10.0.0.1", name: "Shop", siteId: "s1", liveUsers: ["LIVE"], provisioningToken: "tok1" }, { ip: "10.0.0.2", name: "Hall", siteId: "s2", liveUsers: [], provisioningToken: "tok2" }], "t");
    // A command carried by a check-in that another check-in overwrote is handed over again, and never runs twice.
    {
      const T0 = Date.now();
      const ids = (at: number) => s.takeQueuedJobs("tok1", at).map((j) => j.id);
      const one = s.queueJob("tok1", ":log info one", "t"), two = s.queueJob("tok1", ":log info two", "t");
      check("commands go out oldest first", ids(T0).join() === [one.id, two.id].join());
      check("not again while they may still arrive", ids(T0 + 10_000).length === 0);
      check("lost on the way: handed over again, in order", ids(T0 + 41_000).join() === [one.id, two.id].join());
      check("downloaded once only", s.startJob(one) && !s.startJob(one));
      check("the next one waits while the router is busy", ids(T0 + 90_000).length === 0);
      s.finishJob("tok1", one.id, true);
      check("then only the one that was lost goes again", ids(Date.now() + 80_000).join() === two.id);
      two.startedAt = undefined; two.sentAt = new Date(T0 - 40 * 60_000).toISOString();
      check("an old one is left alone", ids(T0 + 90_000).length === 0);
      s.finishJob("tok1", two.id, true);
    }
    s.setState("agents", [{ id: "own", isDefault: true, name: "Owner" }, { id: "ama", name: "Ama", email: "a@b.test", status: "Active", routerIp: "10.0.0.1", walletBalance: 10, settings: { notifyOnVoucherGeneration: true, notifyBySms: true }, permissions: {} }], "t");
    s.setState("voucherBatches", [{ id: "b1", reference: "ONE", routerIps: ["10.0.0.1"], codes: [] }], "t");

    // --- clean-ups
    const month = { packageName: "Month", status: "Used", activatedAtMs: now - 10 * D, usedAtMs: now - 10 * D, expiresAtMs: now + 20 * D };
    s.setState("vouchers", [V("ONCE", { ...month, lastSeenMs: now - 10 * D + 3_600_000 }), V("REGULAR", { ...month, lastSeenMs: now - 2 * D }), V("UNKNOWN", month), V("LIVE", { ...month, lastSeenMs: now - 10 * D }), V("HELD", { ...month, lastSeenMs: now - 10 * D, hold: "paused" }), V("NEW1"), V("OLDX", { status: "Expired", usedAtMs: now - 40 * D }), V("RECENTX", { status: "Expired", usedAtMs: now - 40 * D, expiresAtMs: now - D })], "t");
    s.setState("routerCleanup", { "10.0.0.1": { pruneEnabled: true, pruneAfterDays: 7, vouchersEnabled: true, vouchersAfterDays: 7, runAt: "00:00", lastRunMs: null } }, "t");
    clean.runDueCleanups(now);
    check("clean-up takes only who came once, and old expired vouchers", codes().join() === "REGULAR,UNKNOWN,LIVE,HELD,NEW1,RECENTX", codes());
    check("a pruned customer is in the Trash", JSON.stringify(get("voucherTrash")).includes("ONCE"), get("voucherTrash"));
    s.setState("vouchers", [...get("vouchers"), V("OLDY", { status: "Expired", usedAtMs: now - 40 * D })], "t");
    clean.runDueCleanups(now + 60_000);
    check("it runs once a day", codes().includes("OLDY"));
    const out = await cleanup.POST(ask({ routerIp: "10.0.0.1" }, owner));
    check("Run now works from the screen", out.status === 200 && !codes().includes("OLDY"), codes());
    check("an agent may not run it", (await cleanup.POST(ask({ routerIp: "10.0.0.1" }, `${auth.SESSION_COOKIE}=${token({ sub: "ama", role: "agent" })}`))).status === 403);
    pk.noteLiveVouchers(["UNKNOWN"], now);
    check("being online is remembered", get("vouchers").find((v) => v.code === "UNKNOWN")?.lastSeenMs === now, get("vouchers"));
    s.setState("voucherCleanup", { all: { enabled: true, clearAfterDays: 30 }, routers: {} }, "t");
    s.setState("vouchers", [...get("vouchers"), V("ENDED", { status: "Used", usedAtMs: now - 50 * D, expiresAtMs: now - 40 * D }), V("DATA", { status: "Used", usedAtMs: now - 50 * D })], "t");
    clean.runDueCleanups(now);
    check("the voucher policy takes ended ones, never one with no end date", !codes().includes("ENDED") && codes().includes("DATA"), codes());

    // --- stock and agent alerts
    s.setState("vouchers", Array.from({ length: 22 }, (_, i) => V(`S${i}`)), "t");
    bell.checkStock(now);
    const sell = (n: number) => { let left = n; s.setState("vouchers", get("vouchers").map((v) => (v.status === "Available" && left-- > 0 ? { ...v, status: "Used", activatedAtMs: now } : v)), "t"); bell.checkStock(now); };
    const rings = () => get<{ message: string }>("alertEvents").map((e) => e.message);
    sell(1); check("no alert above the limit", rings().length === 0, rings());
    sell(1); sell(1); check("one alert when stock gets low", rings().length === 1 && rings()[0].includes("20 left"), rings());
    sell(19); check("one alert when it is finished", rings().length === 2 && rings()[0].includes("finished"), rings());
    const before = get("vouchers");
    s.setState("vouchers", [V("A1", { agentId: "ama" }), V("A2", { agentId: "ama" }), ...before], "t");
    await bell.agentMadeVouchers("ama", before, get("vouchers"), now);
    check("the bell says an agent made vouchers", rings()[0].includes("Ama generated 2 vouchers"), rings());
    const log = get<{ channel: string; status: string }>("agentVoucherAlertLog");
    check("an alert that could not go out is not called sent", log.length === 2 && log.every((l) => l.status === "No destination"), log);

    // --- duplicate codes, and what a screen may not undo
    const saved = mergeForWrite({ sub: "o", role: "admin", tid: t.id } as never, "vouchers", [V("a1"), V("B9"), V("b9"), ...get("vouchers")], get("vouchers")) as Row[];
    check("a code is used once only", saved.filter((v) => v.code.toLowerCase() === "a1").length === 1 && saved.filter((v) => v.code.toLowerCase() === "b9").length === 1, saved.slice(0, 5));

    // --- change package
    const start = now - 0.5 * D;
    s.setState("vouchers", [V("C1", { status: "Used", activatedAtMs: start, usedAtMs: start, expiresAtMs: start + D + 3_600_000, soldPrice: "GH₵ 5" }), V("C2", { packageName: "Month", status: "Used", activatedAtMs: now - 3 * D, usedAtMs: now - 3 * D, expiresAtMs: now + 27 * D })], "t");
    const change = (code: string, packageName: string) => customers.POST(ask({ code, action: "package", packageName }, owner));
    const c1 = await change("C1", "Month");
    const row = get("vouchers").find((v) => v.code === "C1")!;
    check("a longer package moves the end, added time kept", c1.status === 200 && row.packageName === "Month" && row.expiresAtMs === start + 30 * D + 3_600_000 && row.soldPrice === 5, row);
    check("a package already used up is refused", (await change("C2", "Day")).status === 400 && get("vouchers").find((v) => v.code === "C2")?.packageName === "Month");
    check("a switched-off package is refused", (await change("C1", "Off")).status === 400);
    const small = await change("C1", "Small");
    check("data only: no end date", small.status === 200 && get("vouchers").find((v) => v.code === "C1")?.expiresAtMs === undefined, get("vouchers"));

    // --- a switched-off site
    s.setState("businessLocations", [{ id: "s1", name: "Shop", enabled: true }, { id: "s2", name: "Hall", enabled: false }], "t");
    check("routers of a switched-off site give no internet", !siteIsOff({ siteId: "s1" }) && siteIsOff({ siteId: "s2" }) && !siteIsOff({ siteId: null }) && controlScript("tok1") !== controlScript("tok2"));

    // --- top-up approved twice
    s.setState("approvalRequests", [{ id: "r1", agentId: "ama", type: "Credit Request", status: "Pending" }], "t");
    const top = () => wallet.POST(ask({ agentId: "ama", amount: 20, requestId: "r1" }, owner));
    const [one, two] = [await top(), await top()];
    check("a top-up is credited once", one.status === 200 && two.status === 409 && get<{ id: string; walletBalance: number }>("agents").find((a) => a.id === "ama")?.walletBalance === 30, get("agents"));

    // --- blocked phone
    const ua = "Mozilla/5.0 (Linux; Android 13) Chrome/120";
    recordAgentSignIn("ama", ua, now, "dev-aaaaaaaaaa");
    recordAgentSignIn("ama", ua, now, "dev-bbbbbbbbbb");
    s.setState("agents", get("agents").map((a) => (a.id === "ama" ? { ...a, devices: (a.devices as { id: string }[]).map((d) => (d.id === "dev-aaaaaaaaaa" ? { ...d, status: "Blocked" } : d)) } : a)), "t");
    const as = (device: string) => auth.sessionFromRequest(new Request("http://x.test/", { headers: { "user-agent": ua, cookie: `${auth.SESSION_COOKIE}=${token({ sub: "ama", role: "agent" })}; ${DEVICE_COOKIE}=${device}` } }));
    check("a blocked phone is signed out, the same model beside it is not", as("dev-aaaaaaaaaa") === null && !!as("dev-bbbbbbbbbb"), [as("dev-aaaaaaaaaa"), as("dev-bbbbbbbbbb")]);

    // --- the login page does what its settings say
    const pub = (path: string, body: unknown, token = "tok1") => new Request(`http://x.test${path}`, { method: "POST", headers: { "content-type": "application/json", "x-hsp-rt": token }, body: JSON.stringify(body) });
    const config = async () => (await (await import("../src/routes/api/portal/config/route")).GET(new Request("http://x.test/api/portal/config?rt=tok1"))).json() as Promise<{ design: Record<string, unknown>; trial: unknown; packages: { devices: number }[] }>;
    const trial = await import("../src/routes/api/portal/trial/route");
    const login = await import("../src/routes/api/portal/voucher/route");
    const feedback = await import("../src/routes/api/portal/feedback/route");
    const portal = (x: Record<string, unknown>) => s.setState("captivePortalConfigs", { s1: x }, "t");
    const { hotspotHtml } = await import("../src/server/hotspotPages");
    const longKey = "a".repeat(40) + "9f559b";
    const oneRouter = get("routers" as string);
    s.setState("routers", [...oneRouter, { ...oneRouter[0], ip: "10.9.9.9", provisioningToken: longKey }], "t");
    check("the router's page tells us which phone it is", (await hotspotHtml("login.html", new Request("http://x.test/login.html"), longKey).text()).includes("&mac=$(mac)"));
    s.setState("routers", oneRouter, "t");
    portal({ freeTrialEnabled: true });
    const plain = await config();
    check("as before when nothing was changed; no trial without a trial package", plain.design.showPackages === true && plain.design.askPhone === "off" && plain.design.advert === null && plain.trial === null && plain.packages[0].devices === 1, plain);
    s.setState("packages", [...get("packages" as string), P("Try", 1, { price: "0", freeTrial: true })], "t");
    portal({ showPackages: false, buyForOtherDevice: false, showDeviceMac: true, showFeedbackButton: true, adsEnabled: true, adText: "Buy <b>bread", phoneCollectionOnActivation: "Required", physicalVoucherLocation: "Front desk", freeTrialEnabled: true, freeTrialBlockMessage: "Done at @company_name" });
    const full = await config();
    check("every switch reaches the customer's page", full.design.showPackages === false && full.design.buyForDevice === false && full.design.showMac === true && full.design.showFeedback === true && (full.design.advert as { text: string }).text === "Buy b bread" && full.design.askPhone === "required" && full.design.voucherPlace === "Front desk" && !!full.trial, full);
    const mac = "AA:BB:CC:00:11:22";
    const got = await trial.POST(pub("/api/portal/trial", { mac }));
    const code = ((await got.json()) as { code?: string }).code ?? "";
    const given = get("vouchers").find((v) => v.code === code);
    check("a free trial gives one voucher, for that phone, not a sale", got.status === 200 && given?.saleType === "Free Trial" && given.boundMac === mac && given.packageName === "Try", given);
    const again = await trial.POST(pub("/api/portal/trial", { mac }));
    check("a second one is refused with the owner's words", again.status === 403 && String(((await again.json()) as { message: string }).message).startsWith("Done at "));
    check("no trial for a phone that is not known", (await trial.POST(pub("/api/portal/trial", { mac: "" }))).status === 400);
    check("the trial voucher signs in without a phone number", (await login.POST(pub("/api/portal/voucher", { username: code, password: code, mac }))).status === 200);
    portal({ freeTrialEnabled: true, freeTrialMode: "Phone verification" });
    check("a code that could not be texted gives no trial", (await trial.POST(pub("/api/portal/trial", { mac: "AA:BB:CC:00:11:33", phone: "0244123456" }))).status === 502 && get("vouchers").filter((v) => v.saleType === "Free Trial").length === 1);
    portal({ phoneCollectionOnActivation: "Required" });
    s.setState("vouchers", [V("PH1"), ...get("vouchers")], "t");
    const bare = await login.POST(pub("/api/portal/voucher", { username: "PH1" }));
    const typed = await login.POST(pub("/api/portal/voucher", { username: "PH1", phone: "024 412 3456" }));
    check("the phone number is asked for and kept", bare.status === 400 && typed.status === 200 && get("vouchers").find((v) => v.code === "PH1")?.redeemerPhone === "0244123456", get("vouchers")[0]);
    check("feedback is refused when it is off", (await feedback.POST(pub("/api/portal/feedback", { message: "hi" }))).status === 404);
    portal({ showFeedbackButton: true });
    check("feedback reaches the owner's bell", (await feedback.POST(pub("/api/portal/feedback", { message: "Slow at night" }))).status === 200 && rings()[0].includes("Slow at night"), rings());
  });
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
