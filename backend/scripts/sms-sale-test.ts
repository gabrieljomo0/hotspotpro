// The platform's texts and WhatsApp messages, SMS sold to businesses, and the landing page switches.
// Arkesel, KOVA IQ and Paystack are played by fake ones here: no real text, message or money.
// Run: npx tsx scripts/sms-sale-test.ts
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.HOTSPOTPRO_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hotspotpro-smssale-"));
process.env.HOTSPOTPRO_RADIUS = "off";
process.env.PAYSTACK_SECRET_KEY = "sk_test_smssale";
process.env.PAYSTACK_API_URL = "http://paystack.test";
process.env.ARKESEL_API_URL = "http://arkesel.test";
process.env.KOVA_API_URL = "http://kova.test";
let passed = 0, failed = 0;
const check = (name: string, ok: boolean, detail: unknown = "") => { if (ok) passed += 1; else failed += 1; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  ${JSON.stringify(detail)?.slice(0, 500)}`}`); };

const texts: { to: string; text: string; key: string }[] = [];
const wa: Record<string, any>[] = [];
const charges: Record<string, any>[] = [];
let refuse = false, waDown = false;
const templates = [
  { id: 1, afr_uuid: "t-hello", template_id: "x1", name: "hello", language: "en", status: "APPROVED", category: "UTILITY", body: "Hello {{1}}, welcome to {{2}}", components: [{ type: "BODY", text: "Hello {{1}}, welcome to {{2}}" }] },
  { id: 2, afr_uuid: "t-code", template_id: "x2", name: "code", language: "en", status: "APPROVED", category: "UTILITY", body: "Your {{1}} code is {{2}}", components: [{ type: "BODY", text: "Your {{1}} code is {{2}}" }] },
  { id: 3, afr_uuid: "t-pic", name: "pic", language: "en", status: "APPROVED", body: "Hi", components: [{ type: "HEADER", format: "IMAGE" }, { type: "BODY", text: "Hi" }] },
  { id: 4, afr_uuid: "t-wait", name: "wait", language: "en", status: "PENDING", body: "Hi", components: [] },
];
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const u = new URL(String(input)), h = (init?.headers ?? {}) as Record<string, string>, body = init?.body ? JSON.parse(String(init.body)) : {};
  const json = (status: number, v: unknown) => new Response(JSON.stringify(v), { status, headers: { "content-type": "application/json" } });
  if (u.host === "arkesel.test") {
    if (refuse) return json(402, { status: "error", message: "Insufficient balance" });
    texts.push({ to: body.recipients[0], text: body.message, key: h["api-key"] });
    return json(200, { status: "success", data: [{ recipient: body.recipients[0], id: "1" }] });
  }
  if (u.host === "kova.test") {
    if (h["X-API-Token"] !== "good-token-12345") return json(401, { status: "error" });
    if (!u.pathname.includes("org_mine")) return json(404, { status: "error" });
    if (u.pathname.endsWith("/inboxes")) return json(200, { status: "success", data: [{ name: "HotspotPro", afr_uuid: "in-1", channel: "whatsapp_business", status: "active" }] });
    if (u.pathname.endsWith("/templates")) return json(200, { status: "success", data: templates });
    if (waDown) return json(422, { status: "error", message: "Not a WhatsApp number" });
    wa.push(body);
    return json(200, { status: "success", data: { message_id: "m" } });
  }
  if (u.host === "paystack.test") {
    if (u.pathname === "/charge" || u.pathname === "/transaction/initialize") { charges.push(body); return json(200, { status: true, data: { reference: body.reference, status: "pay_offline", authorization_url: "https://pay.test/x" } }); }
    return json(404, { status: false, message: "?" });
  }
  throw new Error(`unexpected call to ${u.host}`);
}) as typeof fetch;
const settle = () => new Promise((r) => setTimeout(r, 30));

(async () => {
  const st = await import("../src/server/store");
  const auth = await import("../src/server/auth");
  const sms = await import("../src/server/sms");
  const C = await import("../src/server/smsCredit");
  const B = await import("../src/server/billing");
  const F = await import("../src/server/features");
  const P = await import("../src/server/purchase");
  const G = await import("../src/server/groupInvites");
  const site = await import("../src/server/siteSettings");
  const shop = await import("../src/server/shopCustomers");
  const conn = await import("../src/routes/api/super/connections/route");
  const siteRoute = await import("../src/routes/api/super/site/route");
  const learn = await import("../src/routes/api/learn/register/route");
  const err = (v: unknown) => (v && typeof v === "object" && "error" in v ? String((v as { error: unknown }).error) : "");

  const me = st.createTenant({ name: "Platform", ownerAccountId: null }), shopT = st.createTenant({ name: "Ama Net", ownerAccountId: null }), other = st.createTenant({ name: "Kofi Net", ownerAccountId: null });
  st.saveAccount({ id: "boss", tenantId: me.id, role: "superadmin", name: "Boss", email: "boss@x.test", passwordHash: auth.hashPassword("a-password-1"), createdAt: new Date().toISOString() } as never);
  const cookie = `${auth.SESSION_COOKIE}=${auth.createSessionToken({ email: "boss@x.test", tid: me.id, sub: "boss", role: "admin", sup: true } as never)}`;
  const post = async (route: { POST: (r: Request) => Promise<Response> }, body: unknown, withCookie = true) => {
    const r = await route.POST(new Request("http://x.test/", { method: "POST", headers: { "content-type": "application/json", ...(withCookie ? { cookie } : {}) }, body: JSON.stringify(body) }));
    return { status: r.status, body: (await r.json()) as Record<string, any> };
  };
  const inA = <T,>(fn: () => T) => st.withTenant(shopT.id, fn);
  const left = () => C.smsLeft(shopT.id);
  const connect = (on: boolean) => st.withTenant(me.id, () => st.setState("smsSettings", { enabled: on, gateway: "arkesel", senderId: "HotspotPro", creds: { arkesel: { apiKey: "PLATFORM" } } }, "t"));

  // ---- counting ----
  check("a text is counted the way SMS companies do", [C.smsParts("a".repeat(160)), C.smsParts("a".repeat(161)), C.smsParts("a".repeat(307)), C.smsParts("🙂".repeat(35)), C.smsParts("🙂".repeat(36)), C.smsParts("[".repeat(81)), C.smsParts("")].join() === "1,2,3,1,2,2,1");

  // ---- selling ----
  check("nothing is on sale before a price is set", B.billingSummary(shopT.id).sms === null);
  check("bad bundles are refused", (await Promise.all([[{ sms: 5, price: 3 }], [{ sms: 100, price: 0 }], [{ sms: 100.5, price: 3 }], [{ sms: 100, price: 3 }, { sms: 100, price: 4 }], "x"].map((b) => post(conn, { action: "sms-bundles", bundles: b })))).every((r) => r.status === 400));
  const saved = await post(conn, { action: "sms-bundles", bundles: [{ sms: 500, price: 25 }, { sms: 100, price: 6 }] });
  const [small, big] = C.smsBundles();
  check("bundles are saved, smallest first", saved.status === 200 && small.sms === 100 && small.price === 6 && big.sms === 500, saved.body);
  F.setFeatureTenants("buy-sms", [shopT.id]);
  check("not on sale while the platform cannot send", B.billingSummary(shopT.id).sms === null && /not on sale/.test(err(await B.startMomoPayment(shopT.id, { months: 1, autoRenew: false, phone: "0244123456", product: "sms", bundle: small.id }))));
  connect(true);
  check("on sale once the platform's SMS account works", B.billingSummary(shopT.id).sms?.bundles.length === 2);
  check("...but only where the feature is released", B.billingSummary(other.id).sms === null && !!err(await B.startPayment(other.id, { months: 1, autoRenew: false, callbackUrl: "x", product: "sms", bundle: small.id })));
  check("an unknown bundle is refused", !!err(await B.startPayment(shopT.id, { months: 1, autoRenew: false, callbackUrl: "x", product: "sms", bundle: "sb_nope" })));
  await B.startMomoPayment(shopT.id, { months: 12, autoRenew: true, phone: "0244123456", product: "sms", bundle: small.id });
  const c = charges.at(-1)!;
  check("the prompt asks the bundle's price once, whatever the months", c.amount === 600 && c.metadata.kind === "hotspotpro-sms", c);
  const tx = { status: "success", reference: c.reference, amount: 600, currency: c.currency, channel: "mobile_money", metadata: c.metadata };
  check("too little money adds nothing", !B.applyPayment({ ...tx, amount: 500 }).applied && left() === 0);
  check("a payment we never started adds nothing", !B.applyPayment({ ...tx, reference: "HSP-FAKE-1" }).applied && left() === 0);
  await post(conn, { action: "sms-bundles", bundles: [{ id: small.id, sms: 50, price: 6 }] });
  check("paid: the SMS that were shown are added", B.applyPayment(tx).applied && left() === 100, left());
  check("the same payment twice adds them once", !B.applyPayment(tx).applied && left() === 100);
  check("the payment is in the list, and no months were given", B.billingSummary(shopT.id).payments[0].what === "100 SMS" && !st.getTenant(shopT.id)!.accessUntilMs);

  // ---- sending with bought SMS ----
  check("the business can text now, another cannot", inA(sms.smsReady) && !st.withTenant(other.id, sms.smsReady));
  const one = await inA(() => sms.sendSms("0244000001", "Hello"));
  check("a text goes through the platform's account and costs one", one.ok && texts.at(-1)?.key === "PLATFORM" && texts.at(-1)?.to === "233244000001" && left() === 99, [one, left()]);
  await inA(() => sms.sendSms("0244000001", "x".repeat(200)));
  check("a long text costs two", left() === 97);
  refuse = true;
  const bad = await inA(() => sms.sendSms("0244000001", "Hello"));
  refuse = false;
  check("a refused text costs nothing, and does not tell about our account", !bad.ok && left() === 97 && !/balance|Arkesel/i.test(bad.detail), bad);
  C.giveSms(shopT.id, -96, "t");
  const many = await inA(() => Promise.all([1, 2, 3].map(() => sms.sendSms("0244000001", "Hello"))));
  check("three at once with one left: one goes out", many.filter((r) => r.ok).length === 1 && left() === 0, many);
  check("none left: nothing is sent", !(await inA(() => sms.sendSms("0244000001", "Hello"))).ok && !inA(sms.smsReady));
  st.withTenant(other.id, () => st.setState("region", { country: "Nigeria" }, "t"));
  C.addSmsCredit(shopT.id, 10);
  inA(() => st.setState("smsSettings", { enabled: true, gateway: "arkesel", creds: { arkesel: { apiKey: "OWN" } } }, "t"));
  await inA(() => sms.sendSms("0244000001", "Hello"));
  check("its own company switched on is used instead, bought SMS are kept", texts.at(-1)?.key === "OWN" && left() === 10);
  inA(() => st.setState("smsSettings", { enabled: false }, "t"));
  const gave = await post(conn, { action: "sms-give", tenantId: shopT.id, count: 5 }), took = await post(conn, { action: "sms-give", tenantId: shopT.id, count: -999 });
  check("the super admin gives SMS and takes back at most what is left", gave.status === 200 && took.status === 200 && left() === 0 && (await post(conn, { action: "sms-give", tenantId: "nope", count: 5 })).status === 400);
  check("only the super admin", (await post(conn, { action: "sms-give", tenantId: shopT.id, count: 5 }, false)).status >= 401 && left() === 0);

  // ---- online buyers ----
  C.addSmsCredit(shopT.id, 5);
  const bought = await inA(() => P.textBuyer("0244000002", "Your code: ABC"));
  check("an online buyer's code is on the platform, not on the bought SMS", bought.ok && bought.platform === true && left() === 5 && texts.at(-1)?.to === "233244000002");
  check("the buyer's number is not in the business's log", !JSON.stringify(inA(() => st.listSms(50))).includes("0244000002"));
  await post(conn, { action: "text-buyers", on: false });
  const off = await inA(() => P.textBuyer("0244000002", "Your code: ABC"));
  check("switched off: the business's bought SMS are used, number still hidden", off.ok && !off.platform && left() === 4 && !JSON.stringify(inA(() => st.listSms(50))).includes("0244000002"), off);
  await post(conn, { action: "text-buyers", on: true });

  // ---- new accounts ----
  const n0 = texts.length;
  shop.openShopAccount({ name: "Esi Buyer", phone: "0244000003", reach: "sms" }, null);
  shop.openShopAccount({ name: "Esi Buyer", phone: "0244000003", reach: "both" }, null);
  await settle();
  check("a new shop customer is texted once", texts.length === n0 + 1 && /Hi Esi, .*Shop account/.test(texts.at(-1)!.text), texts.slice(n0));
  const reg = await post(learn, { name: "Yaw Learner", login: "0244000004", password: "a-password-1" }, false);
  await settle();
  check("a new learner is texted", reg.status === 200 && /Hi Yaw, .*learning account/.test(texts.at(-1)!.text) && texts.at(-1)!.to === "233244000004", texts.at(-1));
  await G.welcomeAccount("owner", { phone: "0244000005", email: "", name: "Kojo evil.com", business: "K Net" });
  check("a new business owner is texted", /Congratulations Kojo! Your HotspotPro business account is created/.test(texts.at(-1)!.text));
  const n1 = texts.length;
  await G.welcomeAccount("agent", { phone: "0244000006", email: "", name: "Ag", business: "K Net" });
  await post(conn, { action: "welcome", kind: "learner", sms: false, email: false, text: "Hello {name}" });
  await G.welcomeAccount("learner", { phone: "0244000007", email: "", name: "Le", business: "" });
  check("agents start off, and a kind switched off gets nothing", texts.length === n1, texts.slice(n1));

  // ---- WhatsApp ----
  check("a wrong token or organization is refused and not kept", (await post(conn, { action: "whatsapp", org: "org_mine", token: "bad" })).status === 400 && (await post(conn, { action: "whatsapp", org: "org_other", token: "good-token-12345" })).status === 400 && !(await conn.GET(new Request("http://x.test/", { headers: { cookie } })).then((r) => r.json())).whatsapp.connected);
  const w1 = await post(conn, { action: "whatsapp", org: "org_mine", token: "good-token-12345" });
  check("connected; the token never comes back", w1.status === 200 && w1.body.whatsapp.connected && w1.body.whatsapp.last4 === "2345" && !JSON.stringify(w1.body).includes("good-token"));
  const opts = await post(conn, { action: "whatsapp-options" });
  check("only approved templates are offered, one with a picture is marked", opts.body.templates?.length === 3 && opts.body.templates[1].count === 2 && !!opts.body.templates[2].problem && opts.body.inboxes[0].id === "in-1", opts.body);
  const save = (t: unknown, on = true) => post(conn, { action: "whatsapp-save", on, inbox: "in-1", alsoSms: false, templates: t });
  check("unfinished, unusable or codeless choices are refused", (await Promise.all([{}, { voucher: { id: "t-pic", fields: [] } }, { voucher: { id: "t-code", fields: ["package"] } }, { voucher: { id: "t-code", fields: ["package", "from"] } }, { welcome: { id: "t-hello", fields: ["name", "code"] } }, { welcome: { id: "t-wait", fields: [] } }].map((t) => save(t)))).every((r) => r.status === 400));
  const w2 = await save({ welcome: { id: "t-hello", fields: ["name", "business"] }, voucher: { id: "t-code", fields: ["package", "code"] } });
  check("the messages are saved and on", w2.status === 200 && w2.body.whatsapp.on, w2.body);
  const n2 = texts.length;
  await inA(() => P.textBuyer("0244000008", "Your code: ABC", { code: "ABC", package: "1 day", from: "Ama Net", ref: "R1" }));
  check("a buyer gets the template with the package and code, and no SMS when that is off", wa.at(-1)?.to === "233244000008" && wa.at(-1)?.template_id === "t-code" && wa.at(-1)?.inbox_id === "in-1" && wa.at(-1)?.components[0].parameters.map((p: { text: string }) => p.text).join() === "1 day,ABC" && texts.length === n2, wa.at(-1));
  waDown = true;
  await inA(() => P.textBuyer("0244000008", "Your code: ABC", { code: "ABC", package: "1 day", from: "Ama Net", ref: "R1" }));
  check("WhatsApp refuses: the SMS goes", texts.length === n2 + 1);
  waDown = false;
  await G.welcomeAccount("customer", { phone: "+233244000009", email: "", name: "Abena www.bad.com", business: "" });
  check("a new account gets the welcome template, a typed web address does not get in", wa.at(-1)?.template_id === "t-hello" && !JSON.stringify(wa.at(-1)).includes("bad.com") && texts.length === n2 + 1, wa.at(-1));
  await post(conn, { action: "whatsapp-save", on: true, inbox: "in-1", alsoSms: true, templates: { voucher: { id: "t-code", fields: ["package", "code"] } } });
  const w0 = wa.length;
  await inA(() => P.textBuyer("0244000010", "Your code: ABC", { code: "ABC", package: "1 day", from: "Ama Net", ref: "R1" }));
  check("both on: WhatsApp and SMS", wa.length === w0 + 1 && texts.length === n2 + 2);
  const onDisk = JSON.stringify(st.platformSettings());
  check("the token is only kept locked", !onDisk.includes("good-token"));
  const w3 = await post(conn, { action: "whatsapp-remove" });
  check("disconnected", !w3.body.whatsapp.connected && !w3.body.whatsapp.on);

  // ---- the landing page ----
  st.setPlatformSettings({ site: { nav: { about: false, faq: false, shop: true, plan: true } }, shopLaunched: true });
  const s0 = site.publicSite();
  check("what showed before still shows (old values without a switch are not read)", s0.nav.about && s0.nav.faq && s0.nav.campus && s0.nav.home && s0.nav.install, s0.nav);
  const keys = site.LANDING_PARTS.map((p) => p.key).filter((k) => k !== "isp");
  for (const key of keys) await post(siteRoute, { action: "show", key, on: false });
  const s1 = site.publicSite();
  check("every part can be switched off", keys.every((k) => s1.nav[k] === false) && s1.faq.length === 0 && s1.plan === null && s1.builders.length === 0, s1.nav);
  await post(siteRoute, { action: "save", customNav: [], shopUrl: "" });
  check("saving the menu items leaves the switches alone", keys.every((k) => site.publicSite().nav[k] === false));
  const back = await post(siteRoute, { action: "show", key: "campus", on: true });
  check("and on again, one at a time", back.body.nav.campus === true && back.body.nav.home === false);
  check("the ISP part waits until ISP subscriptions are open", (await post(siteRoute, { action: "show", key: "isp", on: true })).status === 409);
  check("an unknown part, or a stranger, is refused", (await post(siteRoute, { action: "show", key: "zzz", on: true })).status === 400 && (await post(siteRoute, { action: "show", key: "home", on: true }, false)).status >= 401);

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
