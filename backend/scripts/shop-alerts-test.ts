// Archiving shop items, and the messages the super admin gets about orders. No real message is sent: fetch is replaced.
// Run: npx tsx scripts/shop-alerts-test.ts
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.HOTSPOTPRO_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hotspotpro-shopalerts-"));
process.env.HOTSPOTPRO_RADIUS = "off";
let passed = 0, failed = 0;
const check = (name: string, ok: boolean, detail: unknown = "") => { if (ok) passed += 1; else failed += 1; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  ${JSON.stringify(detail).slice(0, 400)}`}`); };
const H = 3600_000;

(async () => {
  const calls: { url: string; body: string }[] = [];
  let refuse = false;
  globalThis.fetch = (async (u: unknown, init?: { body?: string }) => {
    calls.push({ url: String(u), body: String(init?.body ?? "") });
    if (refuse) return new Response("{}", { status: 500 });
    return new Response(String(u).includes("arkesel") ? JSON.stringify({ status: "success", data: [{ recipient: "x" }] }) : "{}");
  }) as typeof fetch;
  const shop = await import("../src/server/shop");
  const al = await import("../src/server/shopAlerts");
  const st = await import("../src/server/store");
  const get = (id: string) => shop.listProducts().find((p) => p.id === id)!;
  const seen = (id: string) => shop.publicShop().products.find((p) => p.id === id);
  const HEX = "sp_start_hex", CAP = "sp_start_cap-ac";
  const buy = (more: Record<string, unknown> = {}) => { const r = shop.placeOrder({ name: "Ama", phone: "0240000000", region: "Accra", address: "Street 1\nby the church", items: [{ productId: HEX, qty: 2 }], ...more }); if ("error" in r) throw new Error(r.error); return r.order; };
  const now = (id: string) => shop.listOrders().find((o) => o.id === id)!;
  const sms = () => calls.filter((c) => c.url.includes("arkesel")), mails = () => calls.filter((c) => c.url.includes("resend"));

  // Archive
  shop.setPrice(HEX, 1000);
  check("archiving takes an item off the shop and keeps it with its price", shop.showProducts([HEX, CAP], false) === 2 && !seen(HEX) && !seen(CAP) && get(HEX).price === 1000 && !get(HEX).show);
  check("an archived item cannot be ordered", "error" in shop.placeOrder({ name: "A", phone: "0240000000", region: "R", address: "S", items: [{ productId: HEX, qty: 1 }] }));
  shop.acceptStarterPrices();
  check("accepting all prices leaves archived items alone", !!get(CAP).starter && !get("sp_start_hap-ac2").starter);
  check("put back: on sale again at its price; one without a price still has none", shop.showProducts([HEX, CAP], true) === 2 && seen(HEX)?.price === 1000 && !!seen(HEX)?.inStock && seen(CAP)?.price === 0);
  check("unknown ids and doing it twice change nothing", shop.showProducts(["nope", HEX, 5], true) === 0 && shop.showProducts("x", false) === 0);

  // Nobody to tell yet
  const early = buy();
  check("nothing connected: nothing is sent, and it is not given up", (await al.sendOrderAlerts()) === 0 && !now(early.id).alert && calls.length === 0);
  const t = st.listTenants()[0] ?? st.createTenant?.("T");
  st.saveAccount({ id: "boss", email: "boss@x.test", phone: "0200000001", passwordHash: "x", role: "superadmin", tenantId: t!.id, createdAt: new Date().toISOString() });
  st.withTenant(t!.id, () => st.setState("smsSettings", { enabled: true, gateway: "arkesel", creds: { arkesel: { apiKey: "k" } } }, "t"));
  process.env.RESEND_API_KEY = "test"; process.env.HOTSPOTPRO_MAIL_FROM = "a@x.test";
  check("connected later: the waiting order is sent, once", (await al.sendOrderAlerts()) === 1 && (await al.sendOrderAlerts()) === 0 && sms().length === 1 && mails().length === 1, calls);
  const text = JSON.parse(sms()[0]!.body) as { message: string; recipients: string[] };
  check("the text has the amount, items, buyer, place and a link", ["Collect GHS 2000.00 on delivery", "2 x MikroTik hEX", "Ama, 0240000000, Street 1 by the church, Accra", "Deliver by", `?order=${early.number}`].every((w) => text.message.includes(w)) && text.recipients[0] === "233200000001", text);
  check("the email is the whole invoice", ["INVOICE", "at GHS 1000.00 = GHS 2000.00", "TOTAL GHS 2000.00", "Deliver to"].every((w) => (JSON.parse(mails()[0]!.body) as { text: string }).text.includes(w)));

  // Paid online: only when the money is in
  calls.length = 0;
  const gps = { lat: 5.6037168, lng: -0.1869644, accuracy: 12 };
  const o = buy({ gps });
  shop.saveOrder({ ...now(o.id), payment: { method: "online", status: "pending", reference: "SHOP-X" } });
  check("an online order that is not paid is not sent and has no delivery time", (await al.sendOrderAlerts()) === 0 && al.dueBy(now(o.id)) === null);
  const tx = { status: "success", reference: "SHOP-X", amount: 200000, currency: "GHS", channel: "mobile_money", metadata: { kind: "hotspotpro-shop", orderId: o.id } };
  shop.applyShopPayment(tx); shop.applyShopPayment(tx);
  for (let i = 0; i < 40 && !now(o.id).alert?.at; i += 1) await new Promise((r) => setTimeout(r, 25));
  const m = (JSON.parse(sms()[0]?.body ?? "{}") as { message?: string }).message ?? "";
  check("the payment sends it by itself, once, as paid and with the map", sms().length === 1 && m.includes("PAID GHS 2000.00") && !m.includes("NOT PAID") && m.includes("maps.google.com/?q=5.60372,-0.18696"), calls);

  // Two at the same time
  calls.length = 0;
  buy(); buy();
  await Promise.all([al.sendOrderAlerts(), al.sendOrderAlerts(), al.sendOrderAlerts()]);
  check("two orders at once: two texts, none twice", sms().length === 2, sms().length);

  // Reminder
  calls.length = 0;
  const base = Date.now();
  check("no reminder early", (await al.sendOrderAlerts(base + 10 * H)) === 0);
  shop.setOrderStatus(o.id, "shipped");
  const open = shop.listOrders().filter((x) => al.dueBy(x) && x.status !== "shipped").length;
  check("one reminder each when a quarter of the time is left, not for one on its way", (await al.sendOrderAlerts(base + 19 * H)) === open && (await al.sendOrderAlerts(base + 20 * H)) === 0 && sms().every((c) => c.body.includes("Still to deliver") && !c.body.includes(o.number)), { open, n: sms().length });

  // Refused
  calls.length = 0; refuse = true;
  const r = buy();
  for (let i = 0; i < 6; i += 1) await al.sendOrderAlerts();
  check("a message nobody accepts is tried three times", sms().length === 3 && now(r.id).alert?.tries === 3, sms().length);
  check("the test message says when it fails", "error" in (await al.testOrderAlert()));
  refuse = false;

  // Paid on delivery
  shop.setOrderStatus(r.id, "delivered");
  check("delivered: paid, and no delivery time any more", now(r.id).payment?.status === "paid" && now(r.id).payment?.amount === 2000 && al.dueBy(now(r.id)) === null);
  shop.setOrderStatus(r.id, "shipped");
  check("taken back: not paid again", now(r.id).payment?.status === "pending" && now(r.id).payment?.method === "delivery");
  shop.setOrderStatus(o.id, "delivered"); shop.setOrderStatus(o.id, "shipped");
  check("one paid online stays paid", now(o.id).payment?.status === "paid" && now(o.id).payment?.channel === "mobile_money");

  // Settings
  check("wrong settings are refused", "error" in al.saveOrderAlerts({ hours: 5 }) && "error" in al.saveOrderAlerts({ phone: "abc" }));
  al.saveOrderAlerts({ hours: 48, phone: "+233200000009", email: false });
  check("the delivery time follows the setting", Date.parse(al.dueBy(now(early.id))!) - Date.parse(early.createdAt) === 48 * H && al.orderAlertSettings().phone === "+233200000009");
  al.saveOrderAlerts({ sms: false }); calls.length = 0; buy();
  check("switched off: nothing is sent", (await al.sendOrderAlerts()) === 0 && calls.length === 0);

  // WhatsApp invoice, sent by the buyer
  check("no number: no WhatsApp link", al.invoiceLink(now(o.id)) === "");
  const digits = (v: string) => al.whatsappDigits(v);
  check("a number or a link with the number in it is read", digits("0244 123 456") === "233244123456" && digits("+44 7700 900123") === "447700900123" && digits("https://wa.me/233244123456") === "233244123456" && digits("wa.me/c/233244123456") === "233244123456" && digits("https://api.whatsapp.com/send?phone=%2B233244123456&text=hi") === "233244123456");
  check("a link without a number, or another site, is refused", [digits("https://wa.me/message/ABC123"), digits("https://chat.whatsapp.com/AbC123456789"), digits("https://evil.test/wa.me/233244123456"), digits("hello"), digits("https://wa.me/qr/1234567890AB")].every((v) => v === null) && "error" in al.saveOrderAlerts({ whatsapp: "https://wa.me/message/ABC123" }));
  al.saveOrderAlerts({ whatsapp: "https://wa.me/233244123456" });
  const wa = new URL(al.invoiceLink(now(o.id))), words = wa.searchParams.get("text") ?? "";
  check("a paid order: invoice with payment, items and place, to the right number", wa.origin === "https://wa.me" && wa.pathname === "/233244123456" && [`*INVOICE ${o.number}*`, "PAID GHS 2000.00", "Paid with Mobile Money", "Reference SHOP-X", "2 x MikroTik hEX", "*Total: GHS 2000.00*", "Ama\n0240000000\nStreet 1 by the church, Accra", "maps.google.com"].every((w) => words.includes(w)), words);
  check("pay on delivery says collect, not paid", decodeURIComponent(al.invoiceLink(now(early.id))).includes("Collect GHS 2000.00 on delivery"));
  al.saveOrderAlerts({ hours: 24 });
  check("other settings keep the number; empty takes it away", al.orderAlertSettings().whatsapp === "233244123456" && !("error" in al.saveOrderAlerts({ whatsapp: "" })) && al.invoiceLink(now(o.id)) === "");

  // Currency
  check("cedis unless changed; an unknown currency is refused", shop.shopCurrency() === "GHS" && "error" in shop.setShopCurrency("XXX") && "error" in shop.setShopCurrency(5));
  process.env.PAYSTACK_SECRET_KEY = "sk_test_x";
  check("paying online is offered in cedis", shop.publicShop().payOnline === true);
  shop.setShopCurrency("USD");
  const usd = buy({ pay: "online" });
  check("dollars: same numbers, no online payment in cedis, order keeps its currency", shop.publicShop().currency === "USD" && !shop.publicShop().payOnline && seen(HEX)?.price === 1000 && usd.payment?.method === "delivery" && usd.currency === "USD" && al.orderWords(usd).sms.includes("USD 2000.00") && al.orderWords(now(early.id)).sms.includes("GHS 2000.00"));
  check("prices suggested in cedis are not offered as dollars", shop.acceptStarterPrices() === 0 && shop.listProducts().filter((p) => p.starter).every((p) => p.price === 0));
  shop.setShopCurrency("GHS");
  check("back to cedis: suggestions are there again", shop.listProducts().some((p) => p.starter && p.price > 0));
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
