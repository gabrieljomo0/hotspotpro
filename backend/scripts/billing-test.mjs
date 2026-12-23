// Paystack subscription billing against a fake Paystack: pay, verify, save the card, automatic
// renewal, the webhook signature, and that free renewals stop once Paystack is set up.
//   npm run build && node scripts/billing-test.mjs
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const data = fs.mkdtempSync(path.join(os.tmpdir(), "hsp-billing-"));
const port = 5200 + Math.floor(Math.random() * 400);
const base = `http://127.0.0.1:${port}`;
const SECRET = "sk_test_fake_billing_key";

// ---- fake Paystack ----
const txs = new Map(); // reference -> transaction
let chargeOutcome = "success";
// The owner typing their MoMo PIN on the phone.
const approve = (reference) => {
  const tx = txs.get(reference);
  Object.assign(tx, { status: "success", authorization: { authorization_code: "AUTH_momo1", reusable: true, channel: "mobile_money", mobile_money_number: tx.mobile_money.phone } });
};
const calls = [];
const fake = http.createServer((req, res) => {
  let b = "";
  req.on("data", (d) => (b += d));
  req.on("end", () => {
    calls.push(`${req.method} ${req.url}`);
    const send = (code, body) => { res.statusCode = code; res.setHeader("content-type", "application/json"); res.end(JSON.stringify(body)); };
    if (req.headers.authorization !== `Bearer ${SECRET}`) return send(401, { status: false, message: "Invalid key" });
    const body = b ? JSON.parse(b) : {};
    if (req.url === "/transaction/initialize") {
      txs.set(body.reference, { ...body, status: "success", channel: "card", customer: { email: body.email },
        authorization: { authorization_code: "AUTH_abc123", reusable: true, channel: "card", brand: "visa", last4: "4081" } });
      return send(200, { status: true, data: { authorization_url: `https://checkout.paystack.test/${body.reference}`, reference: body.reference } });
    }
    if (req.url.startsWith("/transaction/verify/")) {
      const tx = txs.get(decodeURIComponent(req.url.split("/").pop()));
      return tx ? send(200, { status: true, data: tx }) : send(404, { status: false, message: "Transaction not found" });
    }
    if (req.url === "/charge") {
      // Mobile money straight to the phone: MTN / AirtelTigo get the PIN prompt, Telecel asks for a code.
      const otp = body.mobile_money?.provider === "vod";
      txs.set(body.reference, { ...body, status: otp ? "send_otp" : "pay_offline", channel: "mobile_money", customer: { email: body.email } });
      return send(200, { status: true, data: { reference: body.reference, status: otp ? "send_otp" : "pay_offline", display_text: otp ? "Enter the code Telecel sent" : "Approve on your phone" } });
    }
    if (req.url === "/charge/submit_otp") {
      const tx = txs.get(body.reference);
      if (!tx || body.otp !== "123456") return send(400, { status: false, message: "Invalid code" });
      approve(body.reference);
      return send(200, { status: true, data: { reference: body.reference, status: "success" } });
    }
    if (req.url === "/transaction/charge_authorization") {
      const tx = { ...body, status: chargeOutcome, channel: "card", customer: { email: body.email }, authorization: { authorization_code: body.authorization_code, reusable: true, channel: "card", last4: "4081", brand: "visa" } };
      txs.set(body.reference, tx);
      return send(200, { status: true, data: tx });
    }
    send(404, { status: false, message: "nope" });
  });
});
await new Promise((r) => fake.listen(0, "127.0.0.1", r));

const child = spawn(process.execPath, ["dist/server.mjs"], {
  cwd: dir,
  env: { ...process.env, PORT: String(port), HOTSPOTPRO_DATA_DIR: data, HOTSPOTPRO_LOG: "off", HOTSPOTPRO_RADIUS: "off", NODE_ENV: "development",
    PAYSTACK_SECRET_KEY: SECRET, PAYSTACK_API_URL: `http://127.0.0.1:${fake.address().port}`, HOTSPOTPRO_MONTHLY_FEE: "50", PAYSTACK_CURRENCY: "GHS" },
  stdio: ["ignore", "pipe", "pipe"],
});
let out = "";
child.stdout.on("data", (d) => (out += d));
child.stderr.on("data", (d) => (out += d));

let pass = 0, failed = 0;
const check = (name, ok, extra = "") => { ok ? pass++ : failed++; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : "  " + extra}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const send = (method, url, body, cookie = "", extra = {}) =>
  fetch(base + url, { method, headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}), ...extra }, body: body === undefined ? undefined : JSON.stringify(body) });
const cookieOf = (r) => (r.headers.getSetCookie?.() ?? []).map((c) => c.split(";")[0]).filter((c) => !c.endsWith("=")).join("; ");
const json = async (r) => r.json().catch(() => ({}));

try {
  for (let i = 0; i < 40; i++) { try { if ((await fetch(base + "/api/health")).ok) break; } catch {} await sleep(250); }
  let r = await send("POST", "/api/auth/register", { name: "Platform Owner", businessName: "Owner WiFi", email: "owner@example.com", password: "a-good-password" });
  const superCookie = cookieOf(r);
  await send("POST", "/api/super/site", { action: "charging", on: true }, superCookie); // free for everyone until switched on
  const closed = await json(await send("POST", "/api/super/connections", { action: "pricing", percentOn: false }, superCookie));
  check("at least one way to pay must stay on", /at least one/i.test(closed.message ?? ""), JSON.stringify(closed));
  r = await send("POST", "/api/auth/register", { name: "Yaw Owner", businessName: "Yaw Net", email: "yaw@example.com", password: "yaw-password-1" });
  const yaw = cookieOf(r);

  const before = await json(await send("GET", "/api/billing", undefined, yaw));
  check("billing shows the platform price and that Paystack is on", before.enabled === true && before.monthlyFee === 50 && before.currency === "GHS", JSON.stringify(before));
  check("free renewals are refused once Paystack is set up", (await send("POST", "/api/access", { months: 1 }, yaw)).status === 402);
  check("the flat fee is hidden until the super admin switches it on", before.plan === "percent" && before.share?.rate === 3 && before.flat === null && (await send("POST", "/api/billing/pay", { months: 1, plan: "flat" }, yaw)).status === 400, JSON.stringify(before));
  const opened = await json(await send("POST", "/api/super/connections", { action: "pricing", flatOn: true }, superCookie));
  check("…and businesses see it once it is on", opened.pricing?.flatOn === true && (await json(await send("GET", "/api/billing", undefined, yaw))).flat?.perRouter === 50, JSON.stringify(opened.pricing));
  const none = await json(await send("POST", "/api/billing/pay", { months: 1, plan: "flat" }, yaw));
  check("the flat fee is for routers: without one there is nothing to pay", /add a router/i.test(none.message ?? ""), JSON.stringify(none));
  const addRouter = (cookie, n) => send("PUT", "/api/state/routers", { value: [{ ip: `10.0.0.${n}`, name: `Router ${n}`, provisioningToken: `tok-billing-${n}-abcdef` }] }, cookie);
  check("a router is added", (await addRouter(yaw, 1)).ok);
  const access0 = await json(await send("GET", "/api/access", undefined, yaw));

  r = await send("POST", "/api/billing/pay", { months: 2, autoRenew: true, plan: "flat" }, yaw);
  const pay = await json(r);
  check("paying opens Paystack checkout", r.status === 200 && pay.url?.startsWith("https://checkout.paystack.test/"), JSON.stringify(pay));
  const init = txs.get(pay.reference);
  check("the charge is 2 months at the platform price, in pesewas", init?.amount === 10000 && init?.currency === "GHS", JSON.stringify(init));

  r = await send("GET", `/api/billing/verify?reference=${pay.reference}`, undefined, yaw);
  const verified = await json(r);
  check("coming back from Paystack adds the months", r.status === 200 && verified.applied === true && verified.months === 2, JSON.stringify(verified));
  const access1 = await json(await send("GET", "/api/access", undefined, yaw));
  check("…the subscription now runs 60 days longer", Math.round((access1.untilMs - access0.untilMs) / 86400000) === 60, `${access0.untilMs} → ${access1.untilMs}`);
  const again = await json(await send("GET", `/api/billing/verify?reference=${pay.reference}`, undefined, yaw));
  const access2 = await json(await send("GET", "/api/access", undefined, yaw));
  check("checking the same payment again adds nothing", again.applied === false && access2.untilMs === access1.untilMs, JSON.stringify(again));

  const after = await json(await send("GET", "/api/billing", undefined, yaw));
  check("the card is saved for automatic renewal", after.autoRenew === true && after.method?.label === "visa ending 4081" && after.payments?.length === 1, JSON.stringify(after));

  const superList = await send("GET", "/api/super/tenants", undefined, superCookie).then((x) => x.text());
  const yawRow = JSON.parse(superList).tenants?.find((t) => t.name === "Yaw Net");
  check("super admin sees automatic renewal on, without the card's charge code", yawRow?.billing?.autoRenew === true && !superList.includes("AUTH_abc123"), JSON.stringify(yawRow?.billing));

  r = await send("POST", "/api/auth/register", { name: "Esi Owner", businessName: "Esi Net", email: "esi@example.com", password: "esi-password-1" });
  const esi = cookieOf(r);
  check("another business cannot claim that payment", (await send("GET", `/api/billing/verify?reference=${pay.reference}`, undefined, esi)).status === 400);

  // Automatic renewal: move Yaw's end date to tomorrow; the job runs a minute after start-up, then hourly.
  const yawId = (await json(await send("GET", "/api/super/tenants", undefined, superCookie))).tenants?.find((t) => t.name === "Yaw Net")?.id;
  await send("POST", `/api/super/tenants/${yawId}/access`, { untilMs: Date.now() + 86400000 }, superCookie);
  chargeOutcome = "failed";
  check("(test hook) automatic renewal can be run now", (await send("POST", "/api/billing/run-renewals", {}, superCookie)).status === 200);
  const failedRun = await json(await send("GET", "/api/billing", undefined, yaw));
  check("an account without money: nothing is added and the reason is kept", /declined|money/i.test(failedRun.lastResult ?? "") && failedRun.payments.length === 1, JSON.stringify(failedRun));

  // Webhook: a later success that Paystack reports by itself.
  const hookTx = { status: "success", reference: "HSP-HOOK-TEST-1", amount: 5000, currency: "GHS", channel: "card", customer: { email: "yaw@example.com" },
    metadata: { tenantId: yawId, months: 1, autoRenew: true, auto: true, kind: "hotspotpro-subscription" } };
  const raw = JSON.stringify({ event: "charge.success", data: hookTx });
  check("a webhook with a wrong signature is refused", (await fetch(base + "/api/billing/paystack-webhook", { method: "POST", body: raw, headers: { "x-paystack-signature": "bad" } })).status === 401);
  const sig = crypto.createHmac("sha512", SECRET).update(raw).digest("hex");
  const hook = await fetch(base + "/api/billing/paystack-webhook", { method: "POST", body: raw, headers: { "x-paystack-signature": sig, "content-type": "application/json" } });
  const accessHook = await json(await send("GET", "/api/access", undefined, yaw));
  check("a signed webhook adds the month", hook.status === 200 && Math.round((accessHook.untilMs - Date.now()) / 86400000) === 31, String(accessHook.daysLeft));

  const cheap = JSON.stringify({ event: "charge.success", data: { ...hookTx, reference: "HSP-HOOK-CHEAP", amount: 100 } });
  const cheapSig = crypto.createHmac("sha512", SECRET).update(cheap).digest("hex");
  await fetch(base + "/api/billing/paystack-webhook", { method: "POST", body: cheap, headers: { "x-paystack-signature": cheapSig } });
  const accessCheap = await json(await send("GET", "/api/access", undefined, yaw));
  check("a payment below the price adds nothing", accessCheap.untilMs === accessHook.untilMs);

  await send("POST", `/api/super/tenants/${yawId}/access`, { untilMs: Date.now() + 86400000 }, superCookie);
  chargeOutcome = "success";
  // The last attempt was just now; the job waits 12 hours between tries, so clear it through a fresh failure window.
  check("(test hook) renewals run again with force", (await send("POST", "/api/billing/run-renewals", { force: true }, superCookie)).status === 200);
  const renewed = await json(await send("GET", "/api/billing", undefined, yaw));
  const accessAuto = await json(await send("GET", "/api/access", undefined, yaw));
  check("with money on the card the renewal is charged automatically", renewed.payments.some((p) => p.auto && p.months === 2) && accessAuto.daysLeft >= 60, JSON.stringify({ last: renewed.lastResult, days: accessAuto.daysLeft }));
  check("…charging the saved card, not a new checkout", calls.some((c) => c.includes("charge_authorization")));

  // Mobile money: the PIN prompt goes straight to the phone, no checkout page.
  await addRouter(esi, 2);
  const daysBefore = (await json(await send("GET", "/api/access", undefined, esi))).untilMs;
  check("a number that is not mobile money is refused", (await send("POST", "/api/billing/momo", { months: 1, phone: "0301234567" }, esi)).status === 400);
  r = await send("POST", "/api/billing/momo", { months: 1, plan: "flat", autoRenew: true, phone: "+233 24 123 4567" }, esi);
  const momo = await json(r);
  check("MoMo: the PIN prompt is sent to the phone", r.status === 200 && momo.status === "prompt" && txs.get(momo.reference)?.mobile_money?.provider === "mtn" && txs.get(momo.reference)?.mobile_money?.phone === "0241234567", JSON.stringify(momo));
  const waiting = await json(await send("GET", `/api/billing/momo?reference=${momo.reference}`, undefined, esi));
  check("…before the PIN is entered nothing is added", waiting.status === "prompt" && (await json(await send("GET", "/api/access", undefined, esi))).untilMs === daysBefore, JSON.stringify(waiting));
  check("…another business cannot check it", (await send("GET", `/api/billing/momo?reference=${momo.reference}`, undefined, yaw)).status === 400);
  approve(momo.reference);
  const done = await json(await send("GET", `/api/billing/momo?reference=${momo.reference}`, undefined, esi));
  const esiAccess = await json(await send("GET", "/api/access", undefined, esi));
  check("…after the PIN the month is added", done.status === "paid" && Math.round((esiAccess.untilMs - daysBefore) / 86400000) === 30, JSON.stringify(done));
  const twice = await json(await send("GET", `/api/billing/momo?reference=${momo.reference}`, undefined, esi));
  check("…checking again adds nothing more", twice.status === "paid" && (await json(await send("GET", "/api/access", undefined, esi))).untilMs === esiAccess.untilMs);
  const esiBilling = await json(await send("GET", "/api/billing", undefined, esi));
  check("…the number is remembered for next time", esiBilling.momoPhone === "0241234567" && esiBilling.method?.label === "Mobile money 0241234567", JSON.stringify(esiBilling));
  r = await send("POST", "/api/billing/momo", { months: 1, phone: "0201234567" }, esi);
  const voda = await json(r);
  check("Telecel: asks for the code the network sent", voda.status === "otp", JSON.stringify(voda));
  check("…a wrong code is refused", (await send("PUT", "/api/billing/momo", { reference: voda.reference, otp: "999999" }, esi)).status === 400);
  const vodaDone = await json(await send("PUT", "/api/billing/momo", { reference: voda.reference, otp: "123456" }, esi));
  check("…the right code completes the payment", vodaDone.status === "paid", JSON.stringify(vodaDone));

  const off = await json(await send("PUT", "/api/billing/auto-renew", { enabled: false }, yaw));
  check("the owner can switch automatic renewal off", off.autoRenew === false);
  const forgot = await json(await send("DELETE", "/api/billing/method", undefined, yaw));
  check("…and remove the saved card", forgot.method === null);
} catch (e) {
  check("billing test ran", false, String(e));
} finally {
  child.kill("SIGTERM");
  fake.close();
  await sleep(400);
  fs.rmSync(data, { recursive: true, force: true });
}
console.log(`\n${pass} passed, ${failed} failed`);
if (failed) console.log(out.slice(-2000));
process.exit(failed ? 1 : 0);
