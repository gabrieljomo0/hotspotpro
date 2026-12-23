// What businesses owe: share of sales, flat fee per router, SMS, one-time extras, double payments and lock dates.
//   npx tsx scripts/pricing-test.ts
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "hsp-pricing-"));
const DAY = 86400000, now0 = Date.now();
let last: { reference: string; amount: number; metadata: Record<string, unknown> } | null = null;
const fake = http.createServer((req, res) => {
  let b = "";
  req.on("data", (d) => (b += d));
  req.on("end", () => {
    last = JSON.parse(b || "{}");
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ status: true, data: { authorization_url: "https://checkout.test/x", reference: last!.reference } }));
  });
});
let pass = 0, failed = 0;
const check = (name: string, ok: boolean, extra: unknown = "") => { if (ok) pass++; else failed++; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : "  " + JSON.stringify(extra)}`); };

async function main() {
  await new Promise<void>((r) => fake.listen(0, "127.0.0.1", () => r()));
  Object.assign(process.env, { HOTSPOTPRO_DATA_DIR: data, HOTSPOTPRO_LOG: "off", PAYSTACK_SECRET_KEY: "sk_test_x", PAYSTACK_CURRENCY: "GHS", PAYSTACK_API_URL: `http://127.0.0.1:${(fake.address() as { port: number }).port}` });
  delete process.env.SUPABASE_URL;
  // A business long past its date, saved before the server starts.
  const old = now0 - 60 * DAY;
  fs.writeFileSync(path.join(data, "db.json"), JSON.stringify({ version: 2, platform: {}, accounts: [], tenants: { "t-old": { id: "t-old", tag: "OLD1", name: "Old", ownerAccountId: null, status: "active", createdAt: new Date(old).toISOString(), accessUntilMs: old } }, data: {}, events: [], audit: [] }));
  const store = await import("../src/server/store");
  check("starting the server never gives away paid time", store.getTenant("t-old")?.accessUntilMs === old, store.getTenant("t-old"));
  const P = await import("../src/server/pricing");
  const B = await import("../src/server/billing");
  const G = await import("../src/server/accessGate");
  const now = Date.now();

  store.setPlatformSettings({ charging: { on: true, since: now - 45 * DAY }, monthlyFee: 40, site: { pricing: { freeMonths: 0 } } } as never);
  const make = (name: string) => {
    const t = store.createTenant(name, "");
    store.updateTenant(t.id, { createdAt: new Date(now - 45 * DAY).toISOString() });
    return t.id;
  };
  const set = (id: string, key: string, value: unknown) => store.withTenant(id, () => store.setState(key, value, "test"));
  const t = (id: string) => store.getTenant(id)!;
  const router = (ip: string, more = {}) => ({ ip, name: ip, ...more });
  const sell = (id: string, days: number[], price = 100) => {
    set(id, "packages", [{ name: "Day", price: String(price) }]);
    set(id, "vouchers", days.map((d, i) => ({ code: `v${i}`, status: "Used", packageName: "Day", usedAtMs: now - d * DAY })));
    P.syncLedger(id);
  };
  const pay = async (id: string, opts: Record<string, unknown> = {}) => {
    const r = await B.startPayment(id, { months: 1, autoRenew: false, callbackUrl: "http://x", ...opts } as never);
    return "error" in r ? { error: r.error as string } : { tx: { status: "success", reference: last!.reference, amount: last!.amount, currency: "GHS", channel: "card", customer: { email: "" }, metadata: last!.metadata } };
  };
  const mode = (id: string) => store.withTenant(id, () => G.accessDecision());

  // ---- share of sales ----
  const a = make("Share");
  sell(a, [40, 20, 10, 5, 2]);
  let bill = P.billFor(t(a), "percent");
  check("3% of 500 sold is 15", bill.once === 15 && bill.monthly === 0, bill);
  check("the first 30 days are over and unpaid: days of grace, then locked", mode(a).mode === "locked" && mode(a).graceEndsMs < now, mode(a));
  set(a, "vouchers", []);
  P.syncLedger(a);
  check("deleting the used vouchers does not change the bill", P.billFor(t(a), "percent").once === 15);
  const one = await pay(a), two = await pay(a);
  check("the amount asked is the bill", one.tx?.amount === 1500, one);
  check("an amount below the bill is refused", B.applyPayment({ ...one.tx!, amount: 1000 } as never).applied === false && mode(a).locked);
  B.applyPayment(one.tx as never);
  check("paying opens the Wi-Fi again and the bill starts from zero", mode(a).mode === "paid" && !mode(a).locked && P.billFor(t(a), "percent").once === 0, [mode(a), P.billFor(t(a), "percent")]);
  B.applyPayment(two.tx as never);
  check("the same bill paid twice is kept for the next bill", t(a).billCredit === 15, t(a).billCredit);
  check("the same payment is never counted twice", B.applyPayment(two.tx as never).applied === false && t(a).billCredit === 15);

  const quiet = make("No sales");
  check("no sales: nothing to pay and never locked", mode(quiet).mode === "paid" && "error" in (await pay(quiet)), mode(quiet));

  // ---- SMS on the share plan ----
  const s = make("Sms");
  set(s, "smsSettings", { enabled: true });
  sell(s, [0.0]);
  store.updateTenant(s, { salesLedger: { [new Date(now - 3 * DAY).toISOString().slice(0, 10)]: { s: 1000, m: 1 }, [new Date(now - 4 * DAY).toISOString().slice(0, 10)]: { s: 1000 } } });
  bill = P.billFor(t(s), "percent");
  check("SMS adds 0.5%, only for days it was on", bill.lines.find((l) => l.key === "sms-sales")?.amount === 5 && bill.once === 65, bill);

  // ---- flat fee ----
  const f = make("Flat");
  set(f, "routers", [router("1"), router("2"), router("cloud", { vendor: "Cloud" })]);
  sell(f, [3]);
  check("the flat fee cannot be chosen while it is off", "error" in (await pay(f, { plan: "flat" })) && P.planOf(t(f)) === "percent");
  P.setPricing({ flatOn: true, smsMonthly: 10, extras: { remote: 80, balancing: 120, brand: 200 } });
  const flat = await pay(f, { plan: "flat", months: 3 });
  check("2 routers for 3 months at 40, plus the 3% still owed (a cloud gateway is free)", flat.tx?.amount === 24300, flat);
  B.applyPayment(flat.tx as never);
  check("the flat months are added", P.planOf(t(f)) === "flat" && Math.round((mode(f).untilMs - now) / DAY) === 90, mode(f));
  set(f, "smsSettings", { enabled: true });
  bill = P.billFor(t(f), "flat");
  check("SMS joins the next flat bill each month", bill.monthly === 90, bill);
  set(f, "routers", [router("1"), router("2"), router("3")]);
  const past: Record<string, { s: number; r: number }> = {};
  for (let d = 1; d <= 15; d++) past[new Date(now - d * DAY).toISOString().slice(0, 10)] = { s: 500, r: 3 };
  store.updateTenant(f, { salesLedger: past });
  P.syncLedger(f);
  bill = P.billFor(t(f), "flat");
  check("on the flat fee sales are not billed", !bill.lines.some((l) => l.key === "sales"), bill);
  const third = () => mode(f).routers!.find((r) => r.ip === "3")!;
  check("a router added later is not paid by the others: it has its own 7 days", third().untilMs < now + DAY && third().mode !== "locked" && mode(f).routers!.filter((r) => Math.round((r.untilMs - now) / DAY) === 90).length === 2, mode(f).routers);
  set(f, "routers", [router("1"), router("2")]);
  B.choosePlan(f, "percent");
  check("back to the share: the paid flat days stay", P.planOf(t(f)) === "percent" && Math.round((mode(f).untilMs - now) / DAY) === 90 && !t(f).billCredit, [mode(f), t(f).billCredit]);

  // ---- every router on its own ----
  const G2 = await import("../src/server/accessGate");
  const PP = await import("../src/server/pppoe");
  const r = make("Three routers");
  const token = (n: number) => `tok-${n}-abcdefghijkl`;
  const three = [1, 2, 3].map((n) => router(`10.0.0.${n}`, { provisioningToken: token(n), hardwareSerial: `SN${n}` }));
  set(r, "routers", three);
  P.syncLedger(r);
  store.updateTenant(r, { billPlan: "flat", accessUntilMs: now - 20 * DAY, routerSubs: t(r).routerSubs!.map((s) => ({ ...s, sinceMs: now - 40 * DAY })) });
  const rs = () => mode(r).routers!;
  const of = (n: number) => rs().find((x) => x.ip === `10.0.0.${n}`)!;
  const inR = <T,>(fn: () => T) => store.withTenant(r, fn);
  check("nothing paid: every router is locked", mode(r).locked && rs().every((x) => x.locked), mode(r));
  const onlyOne = await pay(r, { plan: "flat", months: 1, routers: [of(1).id] });
  check("paying for one router costs one router", onlyOne.tx?.amount === 4000, onlyOne);
  B.applyPayment(onlyOne.tx as never);
  check("only the paid router opens, the account is not locked", !mode(r).locked && !of(1).locked && of(2).locked && of(3).locked && Math.round((of(1).untilMs - now) / DAY) === 30, rs());
  check("the login page: open on the paid router, closed on the others", inR(() => !G2.portalDeactivated("10.0.0.1") && G2.portalDeactivated("10.0.0.2") && !G2.portalDeactivated(null)));
  set(r, "packages", [{ name: "Day", price: "5" }, { name: "Two", price: "5", routerIps: ["10.0.0.2"] }]);
  set(r, "voucherBatches", [{ id: "b1", routerIps: ["10.0.0.1"] }, { id: "b2", routerIps: ["10.0.0.2"] }, { id: "b12", routerIps: ["10.0.0.1", "10.0.0.2"] }]);
  const kept = inR(() => G2.dropUnpaidVouchers([{ code: "OLD", batchId: "b2" }, { code: "a", batchId: "b1", packageName: "Day" }, { code: "b", batchId: "b2", packageName: "Day" }, { code: "c", batchId: "b12", packageName: "Day" }, { code: "d", batchId: "not-saved-yet", packageName: "Two" }], [{ code: "old" }])).map((v) => v.code).join();
  check("new vouchers only for an unpaid router are refused, old ones stay", kept === "OLD,a,c", kept);
  const saved2 = inR(() => G2.keepUnpaidRouters(three, three.slice(0, 2).map((x) => ({ ...x, name: "changed" })))) as { name: string }[];
  check("an unpaid router cannot be changed, a paid one can, and it can be removed", saved2.length === 2 && saved2[0].name === "changed" && saved2[1].name === "10.0.0.2", saved2);
  set(r, "pppoeCustomers", [{ id: "p1", routerIp: "10.0.0.2", username: "kofi", password: "secret12", dueAtMs: now + 5 * DAY, packageId: "" }]);
  check("monthly customers stop on the locked router and come back when it is paid", inR(() => PP.pppoeLines(token(2), "10.0.0.2", undefined, now, true).join("\n").includes("disabled=yes") && PP.pppoeLines(token(2), "10.0.0.2", undefined, now).join("\n").includes("disabled=no")));
  const C = await import("../src/server/control");
  const script = (n: number) => inR(() => C.controlScript(token(n))) ?? "";
  check("the unpaid router is told to lock, the paid one to stay open", script(2).includes("access: locked") && script(1).includes("access: open"));
  // the same board removed and added again
  set(r, "routers", [three[0], three[1], router("10.0.0.9", { provisioningToken: "tok-new-abcdefgh" })]);
  P.syncLedger(r);
  check("a router removed and added again starts with 7 days…", rs().find((x) => x.ip === "10.0.0.9")?.mode !== "locked");
  set(r, "routers", [three[0], three[1], router("10.0.0.9", { provisioningToken: "tok-new-abcdefgh", hardwareSerial: "SN3" })]);
  P.syncLedger(r);
  check("…only until we see it is the same board: then it is unpaid again", rs().find((x) => x.ip === "10.0.0.9")?.locked === true && t(r).routerSubs!.length === 3, t(r).routerSubs);
  // automatic payment leaves out what the owner left out
  store.updateTenant(r, { billing: { autoRenew: true, months: 1, payments: [], authorization: { code: "x", email: "x", channel: "card", label: "x", reusable: true } } } as never);
  check("a router never paid for is not charged automatically", !B.dueForRenewal(now).includes(r) && B.dueForRenewal(now + 29 * DAY).includes(r));
  const second = await pay(r, { plan: "flat", months: 1, autoRenew: true, routers: [of(2).id] });
  B.applyPayment(second.tx as never);
  check("paying for the second does not move the first or the third", !of(2).locked && Math.round((of(1).untilMs - now) / DAY) === 30 && rs().find((x) => x.ip === "10.0.0.9")!.locked, rs());
  check("a payment naming no router is refused", "error" in (await pay(r, { plan: "flat", routers: [] })) && "error" in (await pay(r, { plan: "percent" })));
  // SMS is for the business, not for each router
  set(r, "smsSettings", { enabled: true });
  const withSms = await pay(r, { plan: "flat", months: 2, routers: [of(1).id] });
  check("SMS is asked with the first router…", withSms.tx?.amount === 10000, withSms);
  B.applyPayment(withSms.tx as never);
  const noSms = await pay(r, { plan: "flat", months: 1, routers: [of(2).id] });
  check("…and not again with the next", noSms.tx?.amount === 4000, noSms);
  // back to the share: what was paid ahead is money on the next bills
  B.choosePlan(r, "percent");
  check("back to the share with one router unpaid: it starts now, 90 + 30 paid days are kept as money", Math.abs((t(r).accessUntilMs ?? 0) - now) < DAY && Math.round(t(r).billCredit ?? 0) === 160, [t(r).accessUntilMs, t(r).billCredit]);
  const back = await pay(r, { plan: "flat", months: 1, routers: [mode(r) && t(r).routerSubs![0].id] });
  check("…and it pays for the flat fee too (the smallest payment is 1)", back.tx?.amount === 100, back);

  // ---- free days and end dates by the super admin ----
  const gd = make("Given days");
  set(gd, "routers", [router("1", { provisioningToken: "tok-gd-1-abcdefgh" }), router("2", { provisioningToken: "tok-gd-2-abcdefgh" })]);
  store.updateTenant(gd, { billPlan: "flat", accessUntilMs: now - 60 * DAY });
  const gdDays = () => mode(gd).routers!.map((x) => Math.round((x.untilMs - now) / DAY)).join();
  mode(gd);
  check("a router is written down when it is first seen, so its 7 days do end", t(gd).routerSubs?.length === 2 && store.withTenant(gd, () => G2.accessDecision(now + 8 * DAY)).locked);
  const gdPaid = await pay(gd, { plan: "flat", months: 3, routers: [mode(gd).routers![0].id] });
  B.applyPayment(gdPaid.tx as never);
  G2.giveDays(gd, 7, now);
  check("free days are added to every router, on top of what it has", gdDays() === "97,7", gdDays());
  G2.setAccessUntil(gd, now - 10 * DAY);
  check("an end date in the past ends every router", mode(gd).locked, mode(gd));
  G2.giveDays(gd, 30, now);
  B.choosePlan(gd, "percent");
  check("days given for free are not paid back as money", !t(gd).billCredit, t(gd).billCredit);

  // ---- free access ----
  const fa = make("Friend");
  set(fa, "routers", [router("1")]);
  sell(fa, [40, 20]);
  check("before: owes and is locked", mode(fa).locked);
  P.setFreeAccess(fa, true, "admin");
  check("free access: open, nothing to pay, nothing charged", mode(fa).mode === "free" && mode(fa).given === true && "error" in (await pay(fa)) && P.monthlyWorth(t(fa)) === 0);
  P.setFreeAccess(fa, false, "admin");
  check("taken back: it pays from today, not for the free time", !mode(fa).locked && P.billFor(t(fa), "percent").once === 0, [mode(fa), P.billFor(t(fa), "percent")]);

  // ---- one-time extras ----
  const x = make("Extras");
  const lb = { multiWanMode: "Load Balancing + Failover", ispLinks: [{}, {}] };
  set(x, "routers", [router("1", lb)]);
  check("load balancing a router only got by default is never billed", P.billFor(t(x), "percent").once === 0 && P.extraState(x, "balancing") === "buy");
  const saved = P.keepPaidExtras(x, [router("1", lb)], [router("1", lb), router("2", lb)]) as { multiWanMode: string; remoteAccessHold?: boolean }[];
  check("a new router starts on one line, a running one is left alone", saved[0].multiWanMode === "Load Balancing + Failover" && saved[1].multiWanMode === "Single WAN" && saved[1].remoteAccessHold === true, saved);
  const lbPay = await pay(x, { product: "balancing" }), lbTwice = await pay(x, { product: "balancing" });
  check("load balancing costs its one-time price", lbPay.tx?.amount === 12000, lbPay);
  B.applyPayment(lbPay.tx as never);
  check("…and is theirs for good, without adding months", P.extraState(x, "balancing") === "owned" && t(x).accessUntilMs === undefined && "error" in (await pay(x, { product: "balancing" })));
  B.applyPayment(lbTwice.tx as never);
  check("…paid twice, the second goes to the next bill", t(x).billCredit === 120);
  check("“Powered by” is locked until it is bought", !store.withTenant(x, () => store.currentTenantIsPro()));
  B.applyPayment((await pay(x, { product: "brand" })).tx as never);
  check("…and open after", store.withTenant(x, () => store.currentTenantIsPro()));
  const y = make("Chose it");
  set(y, "routers", [router("1", lb)]);
  P.noteBalancing(y, "1", lb.multiWanMode);
  check("load balancing the owner switched on goes on the bill once", P.billFor(t(y), "percent").once === 120);
  B.applyPayment((await pay(y)).tx as never);
  check("…and never again", P.billFor(t(y), "percent").once === 0 && P.extraState(y, "balancing") === "owned", P.billFor(t(y), "percent"));

  // ---- the accidental free years ----
  const { resetFreeYears } = await import("../src/server/freeYearReset");
  const boot = Date.parse("2026-12-20T10:00:00Z"), at = Date.parse("2026-12-23T12:00:00Z");
  const gifted = (name: string, patch: Record<string, unknown> = {}) => { const id = make(name); store.updateTenant(id, { createdAt: "2026-10-01T00:00:00Z", accessUntilMs: boot + 365 * DAY, ...patch } as never); return id; };
  const acc = gifted("Accident"), paid = gifted("Paid", { billing: { payments: [{}] } }), given = gifted("Given"), young = gifted("Young", { createdAt: "2026-12-10T00:00:00Z" });
  const month = gifted("Month", { accessUntilMs: boot + 60 * DAY }), hand = gifted("By hand", { accessUntilMs: boot + 360 * DAY });
  store.addAudit({ type: "access", text: "Set online access", tenantId: given });
  store.addAudit({ type: "access", text: "Online access renewed for 12 month(s).", tenantId: "t-super" });
  store.listAudit(1)[0].at = new Date(boot).toISOString();
  check("only the accidental year is taken back", resetFreeYears(at) === 1 && t(acc).accessUntilMs === undefined && [paid, given, young, month, hand].every((id) => typeof t(id).accessUntilMs === "number"), [paid, given, young, month, hand].map((id) => t(id).accessUntilMs));
  store.updateTenant(acc, { accessUntilMs: boot + 365 * DAY });
  check("…once, never again", resetFreeYears(at) === 0 && typeof t(acc).accessUntilMs === "number");

  // ---- other countries, and the share plan closed ----
  const k = make("Kenya");
  set(k, "region", { country: "Kenya" });
  sell(k, [3]);
  check("sales in another currency are not billed as cedis", P.billFor(t(k), "percent").once === 0);
  set(quiet, "routers", [router("1")]);
  P.syncLedger(quiet);
  P.setPricing({ percentOn: false });
  await new Promise((r) => setTimeout(r, 20));
  check("the share closed: a flat bill is due, with its days of grace", mode(quiet).mode === "grace" && P.planOf(t(quiet)) === "flat", mode(quiet));
  store.setPlatformSettings({ charging: { on: false, since: now - 45 * DAY } });
  check("charging off: free, nothing locks, nothing to pay", mode(f).mode === "free" && "error" in (await pay(f)) && P.extraState(y, "remote") === "free");
}
main().catch((e) => check("pricing test ran", false, String(e?.stack ?? e))).finally(() => {
  console.log(`\n${pass} passed, ${failed} failed`);
  fake.close();
  setTimeout(() => { fs.rmSync(data, { recursive: true, force: true }); process.exit(failed ? 1 : 0); }, 300);
});
