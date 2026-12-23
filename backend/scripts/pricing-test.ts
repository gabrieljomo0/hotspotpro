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
  store.updateTenant(f, { flat: { fromMs: now - 16 * DAY, routers: 2, sms: false }, salesLedger: past });
  bill = P.billFor(t(f), "flat");
  check("a router added in between is charged for its days, and sales are not", bill.lines.find((l) => l.key === "added-routers")?.amount === 20 && !bill.lines.some((l) => l.key === "sales"), bill);
  B.choosePlan(f, "percent");
  check("back to the share: the paid flat days stay", P.planOf(t(f)) === "percent" && Math.round((mode(f).untilMs - now) / DAY) === 90, mode(f));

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
