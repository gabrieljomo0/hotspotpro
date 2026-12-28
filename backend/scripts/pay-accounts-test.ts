// Learners signing in with a phone number or an email, the Mobile Money PIN prompt for the shop and courses, and the
// accounts each kind of money goes to. Paystack is played by a fake one here: no real money, no real accounts.
// Run: npx tsx scripts/pay-accounts-test.ts
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.HOTSPOTPRO_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hotspotpro-payacc-"));
process.env.HOTSPOTPRO_RADIUS = "off";
process.env.PAYSTACK_SECRET_KEY = "sk_test_payaccounts";
process.env.PAYSTACK_API_URL = "http://paystack.test";
let passed = 0, failed = 0;
const check = (name: string, ok: boolean, detail: unknown = "") => { if (ok) passed += 1; else failed += 1; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  ${JSON.stringify(detail)?.slice(0, 500)}`}`); };

type Tx = Record<string, unknown> & { status: string };
const txs = new Map<string, Tx>();
const calls: { path: string; body: Record<string, any> }[] = [];
let refuseSub = false, ignoreSub = false, n = 0;
const last = (p: string) => calls.filter((c) => c.path === p).at(-1)!.body;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input), json = (status: number, message: string, data?: unknown) => new Response(JSON.stringify({ status: status < 400, message, data }), { status, headers: { "content-type": "application/json" } });
  if (!url.startsWith("http://paystack.test")) return new Response("{}");
  const u = new URL(url), body = init?.body ? JSON.parse(String(init.body)) : {};
  calls.push({ path: u.pathname, body });
  if (u.pathname === "/bank") return json(200, "ok", u.searchParams.get("type") ? [{ name: "MTN", code: "MTN", type: "mobile_money", active: true }] : [{ name: "MTN", code: "MTN", type: "mobile_money" }, { name: "GCB Bank", code: "040100", type: "ghipps" }]);
  if (u.pathname === "/bank/resolve") return u.searchParams.get("account_number") === "0244000009" ? json(422, "Could not resolve account name") : json(200, "ok", { account_name: "AMA MENSAH" });
  if (u.pathname === "/subaccount") return json(201, "ok", { subaccount_code: `ACCT_${++n}` });
  if (["/transaction/initialize", "/charge", "/transaction/charge_authorization"].includes(u.pathname)) {
    if (refuseSub && body.subaccount) return json(400, "Subaccount is not active");
    const otp = body.mobile_money?.provider === "vod";
    const tx: Tx = { status: otp ? "send_otp" : "pay_offline", reference: body.reference, amount: body.amount, currency: body.currency, channel: "mobile_money", metadata: body.metadata, subaccount: body.subaccount && !ignoreSub ? { subaccount_code: body.subaccount } : {} };
    txs.set(body.reference, tx);
    return json(200, "ok", u.pathname === "/transaction/initialize" ? { authorization_url: "https://pay.test/x", reference: body.reference } : { reference: body.reference, status: tx.status, display_text: "Please approve" });
  }
  if (u.pathname === "/charge/submit_otp") { const t = txs.get(body.reference)!; if (body.otp !== "123456") return json(400, "Wrong code"); t.status = "success"; return json(200, "ok", { status: "success", reference: body.reference }); }
  if (u.pathname.startsWith("/transaction/verify/")) { const t = txs.get(decodeURIComponent(u.pathname.split("/").pop()!)); return t ? json(200, "ok", t) : json(404, "not found"); }
  return json(404, "?");
}) as typeof fetch;

(async () => {
  const L = await import("../src/server/learning");
  const C = await import("../src/server/courses");
  const S = await import("../src/server/shop");
  const P = await import("../src/server/payAccounts");
  const B = await import("../src/server/billing");
  const late = await import("../src/server/latePayments");
  const { listAudit, platformSettings, setPlatformSettings } = await import("../src/server/store");
  const err = (v: unknown) => (v && typeof v === "object" && "error" in v ? String(v.error) : "");

  // ---- signing up ----
  const pw = "a-password-1";
  const a = await L.registerLearner({ name: "Ama", login: "0244 123 456", password: pw });
  check("a learner signs up with only a phone number", !!a.learner && a.learner.email === "" && a.learner.phone === "+233244123456", a);
  const b = await L.registerLearner({ name: "Kofi", login: "Kofi@X.test", password: pw });
  check("...or only an email", b.learner?.email === "kofi@x.test" && !b.learner.phone, b);
  check("a number or email is used once, however it is typed", /phone number/.test(err(await L.registerLearner({ name: "X", login: "+233 24 412 3456", password: pw }))) && /email/.test(err(await L.registerLearner({ name: "X", login: "KOFI@x.test", password: pw }))));
  check("neither, a bad number, a bad email or a short password is refused", (await Promise.all([{}, { login: "12" }, { login: "a@b" }, { login: "0244999999", password: "short" }].map((x) => L.registerLearner({ name: "X", password: pw, ...x })))).every(err));
  const twice = await Promise.all([1, 2].map(() => L.registerLearner({ name: "Esi", login: "0244777888", password: pw })));
  check("a button pressed twice makes one account", twice.filter((r) => r.learner).length === 1);
  check("signs in with the number in any form, or the email", (await Promise.all(["0244123456", "+233244123456", "233 244 123 456"].map((x) => L.signInLearner(x, pw)))).every((r) => r.learner?.id === a.learner!.id) && (await L.signInLearner(" kofi@x.test ", pw)).learner?.id === b.learner!.id);
  check("a wrong password, an unknown number and nothing are refused the same way", new Set([(await L.signInLearner("0244123456", "nope")), (await L.signInLearner("0244123457", pw)), (await L.signInLearner("", pw)), (await L.signInLearner(undefined, undefined))].map(err)).size === 1);
  const fresh = L.newLearnerPassword(a.learner!.id)!;
  check("a new password from the super admin works, the old one no longer", !!(await L.signInLearner("0244123456", fresh)).learner && !!err((await L.signInLearner("0244123456", pw))));

  // ---- a course, paid on the phone ----
  const course = C.createCourse(C.clean({ title: "Hotspot basics", price: 50 }) as never, "me");
  const ama = L.findLearner(a.learner!.id)!, kofi = L.findLearner(b.learner!.id)!;
  const state = (who: typeof ama) => L.dashboardFor(who).courses.find((c) => c.id === course.id)!.status;
  check("a number of no network is refused, nothing is sent", !!err(await L.promptCourse(ama, course.id, "0300000000")) && !calls.some((c) => c.path === "/charge"));
  const p1 = await L.promptCourse(ama, course.id, "0244 123 456") as { status: string };
  check("the prompt goes to the phone with the course's price", p1.status === "prompt" && last("/charge").amount === 5000 && last("/charge").mobile_money.phone === "0244123456" && last("/charge").mobile_money.provider === "mtn", last("/charge"));
  check("no email given: Paystack gets a stand-in without the phone number in it", /^buyer-[0-9a-f]{12}@/.test(last("/charge").email) && !last("/charge").email.includes("244123456"), last("/charge").email);
  check("no account chosen: it goes to the main Paystack account", !("subaccount" in last("/charge")));
  check("not open before the PIN", state(ama) === "pending" && ((await L.coursePrompt(ama, course.id)) as { status: string }).status === "prompt");
  const ref1 = last("/charge").reference as string;
  txs.get(ref1)!.status = "success";
  check("another learner cannot use this payment", !!err(await L.verifyCoursePayment(kofi.id, ref1)) && state(kofi) !== "active");
  check("approved: the course opens", ((await L.coursePrompt(ama, course.id)) as { status: string }).status === "paid" && state(ama) === "active");
  await L.promptCourse(kofi, course.id, "0200000001");
  check("Telecel asks for a code; a wrong one is refused", ((await L.coursePrompt(kofi, course.id)) as { status: string }).status === "otp" && !!err(await L.courseCode(kofi, course.id, "111111")) && state(kofi) !== "active");
  check("the right code opens the course", ((await L.courseCode(kofi, course.id, "123456")) as { status: string }).status === "paid" && state(kofi) === "active");

  // ---- receiving accounts ----
  const banks = await P.payoutBanks() as { banks: { code: string; type: string }[] };
  check("networks and banks come from Paystack, each once", banks.banks.length === 2 && banks.banks.find((x) => x.code === "MTN")?.type === "momo", banks);
  check("whose number it is comes from Paystack", ((await P.whoseAccount({ bank: "MTN", number: "0244 111 222" })) as { name: string }).name === "AMA MENSAH");
  check("no label, unknown bank or bad number is refused", (await Promise.all([{ bank: "MTN", number: "0244111222" }, { bank: "NOPE", number: "0244111222", label: "A" }, { bank: "MTN", number: "12", label: "A" }].map((v) => P.addPayAccount(v)))).every((r) => err(r)) && !calls.some((c) => c.path === "/subaccount"));
  const shopAcc = await P.addPayAccount({ label: "Shop MoMo", bank: "MTN", number: "0244111222" }) as { account: { id: string; code: string; name: string } };
  const courseAcc = await P.addPayAccount({ label: "Course bank", bank: "040100", number: "1234567890123" }) as typeof shopAcc;
  check("added: the main account keeps nothing of it", !!shopAcc.account && last("/subaccount").percentage_charge === 0 && shopAcc.account.name === "AMA MENSAH", shopAcc);
  check("the same number or name twice is refused", !!err(await P.addPayAccount({ label: "Other", bank: "MTN", number: "0244111222" })) && !!err(await P.addPayAccount({ label: "shop momo", bank: "MTN", number: "0244111223" })));
  check("a number Paystack cannot name needs the name typed", !!err(await P.addPayAccount({ label: "Third", bank: "MTN", number: "0244000009" })) && !!((await P.addPayAccount({ label: "Third", bank: "MTN", number: "0244000009", name: "Yaw" })) as { account?: unknown }).account);
  check("an unknown account cannot be chosen", !!err(P.savePayRoutes({ shop: "pa_nope" })));
  P.savePayRoutes({ shop: shopAcc.account.id, course: courseAcc.account.id });
  check("chosen for shop and courses; the rest stays on the main account", P.payAccountsView().routes.shop === shopAcc.account.id && P.payAccountsView().routes.course === courseAcc.account.id && !P.payAccountsView().routes.subscription);
  check("Paystack's codes and the key mark are not shown", !/ACCT_|keyTag/.test(JSON.stringify(P.payAccountsView())));

  // ---- a shop order, paid on the phone ----
  S.setShopOpen(true);
  S.setPrice("sp_start_hex", 1000);
  const buy = (x: Record<string, unknown>) => S.placeOrder({ name: "Esi", phone: "0240000000", region: "Accra", address: "Street 1", items: [{ productId: "sp_start_hex", qty: 1 }], ...x });
  const pay = (id: string) => S.listOrders().find((o) => o.id === id)!.payment!;
  check("the shop offers the prompt", S.publicShop().payPrompt === true);
  check("the prompt needs a Mobile Money number, not an email", !!err(buy({ pay: "prompt", payPhone: "12" })) && !err(buy({ pay: "prompt", payPhone: "0244111333" })));
  check("the card page still needs an email", !!err(buy({ pay: "online" })));
  const order = (buy({ pay: "prompt", payPhone: "0244111333" }) as { order: { id: string; number: string } }).order;
  await S.promptOrder(order.id, "0244111333");
  check("the money is sent to the shop's account, which pays Paystack's fee", last("/charge").subaccount === shopAcc.account.code && last("/charge").bearer === "subaccount" && last("/charge").amount === 100000, last("/charge"));
  const r1 = last("/charge").reference as string;
  await S.promptOrder(order.id, "0244111334");
  const r2 = last("/charge").reference as string;
  check("trying another number is a new payment; the first try is kept", r1 !== r2 && pay(order.id).reference === r2 && pay(order.id).tried?.includes(r1), pay(order.id));
  // The first prompt is approved late, with nobody on the page.
  txs.get(r1)!.status = "success";
  setPlatformSettings({ shopOrders: platformSettings().shopOrders!.map((o) => (o.id === order.id ? { ...o, payment: { ...o.payment!, startedAt: new Date(Date.now() - 5 * 60_000).toISOString() } } : o)) });
  await late.recoverPlatformPayments();
  check("a first prompt approved late still marks the order paid", pay(order.id).status === "paid" && pay(order.id).reference === r1, pay(order.id));
  const charges = calls.filter((c) => c.path === "/charge").length;
  check("a paid order sends no more prompts", ((await S.promptOrder(order.id, "0244111333")) as { status: string }).status === "paid" && calls.filter((c) => c.path === "/charge").length === charges);
  S.applyShopPayment({ ...txs.get(r2)!, status: "success" } as never);
  check("paid twice: the super admin is told to send one back", listAudit().some((x) => x.text.includes("paid a second time") && x.text.includes(r2)));
  const landed = () => P.payAccountsView().landed;
  check("where the money went is written down", landed().some((x) => x.reference === r1 && x.account === "Shop MoMo" && x.amount === 1000 && !x.wanted), landed());

  const o2 = (buy({ pay: "prompt", payPhone: "0244111333" }) as { order: { id: string } }).order;
  await S.promptOrder(o2.id, "0244111333");
  const d = S.payOnDelivery(o2.id) as { order: { payment: { method: string } } };
  check("the buyer can pay on delivery after all", d.order.payment.method === "delivery");
  txs.get(last("/charge").reference)!.status = "success";
  S.applyShopPayment(txs.get(last("/charge").reference) as never);
  check("...and the prompt approved after that still counts", pay(o2.id).status === "paid");

  // ---- Paystack does not play along ----
  ignoreSub = true;
  const o3 = (buy({ pay: "prompt", payPhone: "0244111333" }) as { order: { id: string } }).order;
  await S.promptOrder(o3.id, "0244111333");
  txs.get(last("/charge").reference)!.status = "success";
  await S.orderPrompt(o3.id);
  check("money that went to the main account instead is shown as that", landed()[0].account === "Main Paystack account" && landed()[0].wanted === "Shop MoMo", landed()[0]);
  ignoreSub = false;
  const o5 = (buy({ pay: "prompt", payPhone: "0244111333" }) as { order: { id: string } }).order;
  await S.promptOrder(o5.id, "0244111333");
  const t5 = txs.get(last("/charge").reference)!; t5.status = "success";
  const { subaccount: _left, ...message } = t5;
  S.applyShopPayment(message as never);
  await new Promise((r) => setTimeout(r, 50));
  check("a message without the account: Paystack is asked where it went", landed()[0].reference === t5.reference && landed()[0].account === "Shop MoMo" && !landed()[0].wanted, landed()[0]);
  refuseSub = true;
  const o4 = (buy({ pay: "prompt", payPhone: "0244111333" }) as { order: { id: string } }).order;
  const s4 = await S.promptOrder(o4.id, "0244111333") as { status: string };
  check("an account Paystack refuses does not stop the sale", s4.status === "prompt" && !last("/charge").subaccount && last("/charge").metadata.payTo === shopAcc.account.id, last("/charge"));
  refuseSub = false;

  // ---- the course page, removing, another Paystack account ----
  const yaa = (await L.registerLearner({ name: "Yaa", login: "yaa@x.test", password: pw })).learner!;
  const e = await L.enroll(yaa, course.id, "https://x.test/back") as { url?: string };
  check("card: Paystack's page, for the courses' account", !!e.url && last("/transaction/initialize").subaccount === courseAcc.account.code && last("/transaction/initialize").email === "yaa@x.test", last("/transaction/initialize"));
  P.removePayAccount(shopAcc.account.id);
  check("a removed account gets nothing more", !P.payAccountsView().routes.shop && P.payAccountsView().accounts.every((x) => x.id !== shopAcc.account.id));
  process.env.PAYSTACK_SECRET_KEY = "sk_test_another";
  check("with another Paystack account the old accounts are not used", B.paystackEnabled() && !P.payAccountsView().routes.course && P.payAccountsView().accounts.every((x) => !x.usable) && !!err(P.savePayRoutes({ course: courseAcc.account.id })));

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
