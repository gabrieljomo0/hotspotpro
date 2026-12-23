// Money that arrives late or while nobody is looking still gives the voucher, once; and "only while online" time runs out.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
process.env.HOTSPOTPRO_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hsp-late-"));
delete process.env.SUPABASE_URL;
process.env.PAYSTACK_SECRET_KEY = "sk_test_platform0000";
let passed = 0, failed = 0;
const check = (name: string, ok: boolean, detail: unknown = "") => { if (ok) passed += 1; else failed += 1; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  ${JSON.stringify(detail)}`}`); };

// A pretend Paystack: `status` is what it says about a payment.
let status = "ongoing", amount = 500, down = false, meta: unknown = {}, asked = 0;
globalThis.fetch = (async (u: unknown) => {
  const url = String(u);
  if (down) throw new Error("no network");
  const answer = (data: unknown) => new Response(JSON.stringify({ status: true, data }), { status: 200 });
  if (url.endsWith("/charge")) return answer({ status: "pay_offline" });
  if (url.includes("/transaction/verify/")) { asked += 1; return answer({ status, amount, currency: "GHS", reference: decodeURIComponent(url.split("/verify/")[1]), metadata: meta }); }
  return answer({});
}) as typeof fetch;

(async () => {
  const s = await import("../src/server/store");
  const buy = await import("../src/server/purchase");
  const hook = await import("../src/routes/api/webhooks/paystack/route");
  const { decide, usedSeconds } = await import("../src/server/radius");
  const { findVoucher } = await import("../src/server/packages");
  const t = s.createTenant({ name: "n", ownerAccountId: "o" });
  await s.withTenant(t.id, async () => {
    s.setState("paymentSettings", { gateway: "Paystack", sandboxMode: false, paystackSecretKey: "sk_test_business0000" }, "t");
    s.setState("packages", [{ id: "p1", name: "Day", price: "GH₵ 5", durationValue: 1, durationUnit: "Hours", downloadMbps: 5, uploadMbps: 5, fupValue: null, fupUnit: "GB", status: "Active" }], "t");
    const start = async () => { const r = await buy.createPurchase({ packageId: "p1", phone: "0241234567", buyerType: "self", origin: "https://x.test" }); if (!r.ok) throw new Error(r.message); return r.payment; };
    const age = (p: { id: string }, min: number) => { const x = s.getPayment(p.id)!; x.createdAt = new Date(Date.now() - min * 60_000).toISOString(); x.askedAt = undefined; };
    const vouchers = () => ((s.getState("vouchers")?.value ?? []) as unknown[]).length;
    const now = (p: { id: string }) => s.getPayment(p.id)!;

    let p = await start();
    status = "abandoned"; age(p, 2);
    await buy.recoverPayments();
    check("still typing the PIN: it keeps waiting", now(p).status === "pending", now(p));
    delete (s.currentDatabase().data[t.id].payments as Record<string, unknown>)[p.id];
    status = "success";
    p = await start(); age(p, 2);
    await buy.recoverPayments(); await buy.recoverPayments();
    check("paid with the page closed: the voucher is made, once", now(p).status === "paid" && vouchers() === 1 && !!findVoucher(now(p).voucherCode!), now(p));

    p = await start(); age(p, 45);
    await buy.refreshPending(now(p));
    check("opened again after 45 minutes: it was paid, not failed", now(p).status === "paid" && vouchers() === 2, now(p));

    status = "ongoing";
    p = await start(); age(p, 45);
    await buy.refreshPending(now(p));
    const gaveUp = now(p).status;
    status = "success";
    await hook.POST(new Request("https://x.test/api/webhooks/paystack", { method: "POST", body: JSON.stringify({ data: { reference: p.id } }) }));
    check("given up on, then the money came: the voucher is still made", gaveUp === "failed" && now(p).status === "paid" && !now(p).failureReason && vouchers() === 3, [gaveUp, now(p)]);

    down = true;
    p = await start().catch(() => null as never);
    down = false;
    const lost = s.allPayments().find((x) => x.status === "failed")!;
    age(lost, 5);
    await buy.recoverPayments();
    check("no answer when it was started, but the customer paid: found again", !p && now(lost).status === "paid" && vouchers() === 4, lost);

    amount = 100;
    p = await start(); age(p, 2);
    await buy.recoverPayments();
    asked = 0; age(p, 40);
    await buy.recoverPayments();
    check("too little paid: no voucher, also not later", now(p).status === "failed" && now(p).underpaid === true && asked === 0 && vouchers() === 4, now(p));
    amount = 500; status = "ongoing";
    p = await start(); age(p, 26 * 60);
    await buy.refreshPending(now(p));
    asked = 0; await buy.recoverPayments();
    check("not paid for a day: failed and left alone", now(p).status === "failed" && asked === 0, [now(p), asked]);

    // Time that runs only while online.
    const v = { code: "ONLINE1", password: null, packageName: "Day", status: "Used", countFrom: "usage", activatedAtMs: 1, generatedAtMs: 1, agentId: "", batchId: null } as never;
    const yes = () => true;
    const session = (id: string, seconds: number) => s.saveSession({ id, username: "ONLINE1", routerIp: "1.1.1.1", startedAt: new Date().toISOString(), updatedAt: new Date().toISOString(), stoppedAt: new Date().toISOString(), bytesIn: 0, bytesOut: 0, seconds });
    const a = decide(v, yes, "AA:AA:AA:AA:AA:AA");
    session("s1", 3000);
    const b = decide(v, yes, "AA:AA:AA:AA:AA:AA");
    session("s2", 700);
    const c = decide(v, yes, "AA:AA:AA:AA:AA:AA");
    check("an hour online: 60 minutes, then the 10 that are left, then finished", a.ok && a.seconds === 3600 && b.ok && b.seconds === 600 && !c.ok && usedSeconds(v) === 3700, [a, b, c]);
    const more = decide({ ...(v as object), extraSeconds: 1800 } as never, yes, "AA:AA:AA:AA:AA:AA");
    check("time added by the owner counts", more.ok && more.seconds === 1700, more);
    const cal = decide({ ...(v as object), countFrom: "signin", expiresAtMs: Date.now() + 900_000 } as never, yes, "AA:AA:AA:AA:AA:AA");
    check("a voucher with a fixed end is not touched by this", cal.ok && cal.seconds >= 899 && cal.seconds <= 900, cal);

    s.addEvent({ tenantId: t.id, id: "e", source: "other", receivedAt: "", verified: false, headers: {}, body: "x".repeat(2_000_000) } as never);
    check("a huge message to a callback address is not kept", JSON.stringify(s.listEvents(1)).length < 500);
  });

  // The platform's own bills.
  const { recoverPlatformPayments } = await import("../src/server/latePayments");
  const at = new Date(Date.now() - 5 * 60_000).toISOString();
  s.setPlatformSettings({ ispSubs: [{ id: "isp_1", key: "k", providerId: "starlink", accountNumber: "ACC-1", name: "Ama", phone: "0241234567", monthlyBill: 5, paidUntil: at.slice(0, 10), autoRenew: false, months: 1, payments: [], createdAt: at, updatedAt: at, pending: [{ reference: "ISP-LATE-1", months: 1, bill: 5, fee: 0, total: 5, auto: false, at }] }] } as never);
  s.updateTenant(t.id, { billing: { autoRenew: false, months: 1, payments: [], quotes: [{ reference: "HSP-LATE-1", at, product: "siteblock", plan: "flat", months: 1, total: 5, lines: [], fromMs: 0, throughMs: null, routers: 1 }] } } as never);
  const bills = () => (s.getTenant(t.id) as unknown as { billing: { payments: unknown[] } }).billing.payments.length;
  const isp = () => s.platformSettings().ispSubs![0].payments.length;
  status = "ongoing"; meta = { kind: "hotspotpro-siteblock", tenantId: t.id, ispId: "isp_1", months: 1 };
  await recoverPlatformPayments();
  const before = [bills(), isp()];
  status = "success";
  await recoverPlatformPayments(); await recoverPlatformPayments();
  check("a bill and an internet provider bill paid with the page closed are added once", before.join() === "0,0" && bills() === 1 && isp() === 1, [before, bills(), isp()]);
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
