// Shop accounts: a name and phone before an invoice or an order, and texting those customers. No real text is sent.
// Run: npx tsx scripts/shop-account-test.ts
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.HOTSPOTPRO_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hotspotpro-shopaccount-"));
process.env.HOTSPOTPRO_RADIUS = "off";
process.env.HOTSPOTPRO_SESSION_SECRET ||= "test-secret-test-secret-test-secret";
let passed = 0, failed = 0;
const check = (name: string, ok: boolean, detail: unknown = "") => { if (ok) passed += 1; else failed += 1; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  ${JSON.stringify(detail).slice(0, 400)}`}`); };

(async () => {
  const texts: { message: string; recipients: string[] }[] = [];
  globalThis.fetch = (async (_u: unknown, init?: { body?: string }) => { texts.push(JSON.parse(String(init?.body))); return new Response(JSON.stringify({ status: "success", data: [{ recipient: "x" }] })); }) as typeof fetch;
  const st = await import("../src/server/store");
  const shop = await import("../src/server/shop");
  const cs = await import("../src/server/shopCustomers");
  const account = await import("../src/routes/api/shop/account/route");
  const orderRoute = await import("../src/routes/api/shop/order/route");
  const planRoute = await import("../src/routes/api/plan/estimate/route");
  const superRoute = await import("../src/routes/api/super/shop-customers/route");
  const req = (method: string, body?: unknown, cookie = "") => new Request("http://localhost/api/x", { method, headers: { "content-type": "application/json", cookie }, ...(body ? { body: JSON.stringify(body) } : {}) });
  type Answer = { customer: { name: string; phone: string; reach: string; offers: boolean } | null; history: { kind: string; number: string }[]; message?: string; needAccount?: boolean };
  const open = async (body: unknown, cookie = "") => { const r = await account.POST(req("POST", body, cookie)); return { status: r.status, body: (await r.json()) as Answer, cookie: (r.headers.get("set-cookie") ?? "").split(";")[0]!, raw: r.headers.get("set-cookie") ?? "" }; };
  const me = async (cookie: string) => (await (await account.GET(req("GET", undefined, cookie))).json()) as Answer;
  const HEX = "sp_start_hex";
  shop.setPrice(HEX, 1000);
  const orderBody = { name: "Ama", phone: "0240000000", region: "Accra", address: "Street 1", items: [{ productId: HEX, qty: 1 }] };
  const invoiceBody = { mode: "custom", items: [{ key: `shop:${HEX}`, qty: 1 }], location: "Town", region: "Region", name: "Ama", phone: "0240000000" };

  // Nothing without an account
  const noOrder = await orderRoute.POST(req("POST", orderBody)), noInvoice = await planRoute.POST(req("POST", invoiceBody));
  check("no account: no order and no invoice", noOrder.status === 401 && noInvoice.status === 401 && ((await noOrder.json()) as Answer).needAccount === true && shop.listOrders().length === 0);
  check("a made-up cookie is nobody", (await me("hotspotpro_shopper=abc.def")).customer === null && (await orderRoute.POST(req("POST", orderBody, "hotspotpro_shopper=abc.def"))).status === 401);

  // Opening one
  const good = { name: "Ama Mensah", phone: "024 000 0000", reach: "both", offers: false };
  const wrong = await Promise.all([{ ...good, name: "" }, { ...good, phone: "12" }, { ...good, phone: "hello there" }, { ...good, reach: "pigeon" }].map((b) => open(b)));
  check("name, phone and how to reach them are needed", wrong.every((r) => r.status === 400 && !r.cookie), wrong.map((r) => r.body));
  const a = await open(good);
  check("an account with the number in full, and its own cookie", a.status === 200 && a.body.customer?.phone === "+233240000000" && a.cookie.startsWith("hotspotpro_shopper=") && /httponly/i.test(a.raw) && (await me(a.cookie)).customer?.name === "Ama Mensah", a);
  check("offers only when ticked, never by guess", a.body.customer?.offers === false && (await open({ ...good, phone: "0240000009", offers: "yes" })).body.customer?.offers === false);

  // Using it
  const o = await orderRoute.POST(req("POST", { ...orderBody, customerId: "sc_other", device: "x" }, a.cookie)), i = await planRoute.POST(req("POST", invoiceBody, a.cookie));
  const kept = await me(a.cookie);
  check("order and invoice are made and shown in the account", o.status === 200 && i.status === 200 && kept.history.length === 2 && kept.history.some((h) => h.kind === "invoice") && shop.listOrders()[0]?.customerId !== "sc_other", [o.status, i.status, kept]);
  const other = await open({ ...good, name: "Somebody" });
  check("the same number elsewhere is the same customer, but sees nothing made before", other.status === 200 && other.body.history.length === 0 && (await me(other.cookie)).history.length === 0 && (await me(a.cookie)).history.length === 2 && cs.shopCustomers().customers.filter((c) => c.phone === "+233240000000").length === 1);
  const moved = await open({ ...good, phone: "+233 24 111 1111", offers: true }, a.cookie);
  check("changing the number keeps the account and its history", moved.body.customer?.phone === "+233241111111" && moved.body.history.length === 2);

  // Super admin
  const t = st.listTenants()[0] ?? st.createTenant?.("T");
  st.saveAccount({ id: "boss", email: "boss@x.test", phone: "0200000001", passwordHash: "x", role: "superadmin", tenantId: t!.id, createdAt: new Date().toISOString() });
  check("only the super admin sees the customers", (await superRoute.GET(req("GET"))).status >= 401 && (await superRoute.GET(req("GET", undefined, a.cookie))).status >= 401 && (await superRoute.POST(req("POST", { action: "text" }, a.cookie))).status >= 401);
  const ama = cs.shopCustomers().customers.find((c) => c.phone === "+233241111111")!;
  check("the list shows what each one did", ama.orders === 1 && ama.invoices === 1 && !!ama.last && !!ama.offersAt, ama);
  const kojo = (await open({ name: "Kojo B", phone: "+2348031234567", reach: "whatsapp", offers: true })), nana = await open({ name: "Nana", phone: "0240000022", reach: "sms", offers: false });
  void kojo; void nana;
  const ids = cs.shopCustomers().customers.map((c) => c.id);
  check("no SMS connected: says so", "error" in (await cs.textShopCustomers({ kind: "offer", ids, message: "Routers are cheaper" })));
  st.withTenant(t!.id, () => st.setState("smsSettings", { enabled: true, gateway: "arkesel", creds: { arkesel: { apiKey: "k" } } }, "t"));
  const offer = await cs.textShopCustomers({ kind: "offer", ids, message: "Hello {name}, routers are cheaper" });
  check("an advert goes only to those who agreed and take SMS, with how to stop", "sent" in offer && offer.sent === 1 && offer.skipped === ids.length - 1 && texts.length === 1 && texts[0]!.recipients[0] === "233241111111" && texts[0]!.message.includes("Hello Ama, routers") && texts[0]!.message.includes("/shop/account"), [offer, texts]);
  texts.length = 0;
  const about = await cs.textShopCustomers({ kind: "invoice", ids, message: "Hello {name}, {number} of {total} is ready" });
  check("about an invoice: only those who have one, with its number and total", "sent" in about && about.sent === 1 && /(EST|ORD)-\d{4} of GHS 1000\.00/.test(texts[0]!.message) && !texts[0]!.message.includes("Stop offers"), texts);
  check("an advert cannot carry an invoice number; empty messages and nobody chosen send nothing", "error" in (await cs.textShopCustomers({ kind: "offer", ids, message: "See {number}" })) && "error" in (await cs.textShopCustomers({ kind: "offer", ids, message: " " })) && (await cs.textShopCustomers({ kind: "offer", message: "Hello all" }) as { sent: number }).sent === 0);
  cs.stopOffers(ama.id); texts.length = 0;
  await cs.textShopCustomers({ kind: "offer", ids, message: "Again" });
  check("offers stopped: no advert any more", texts.length === 0);
  check("deleted: signed out, the order stays", cs.removeShopCustomer(ama.id) && (await me(moved.cookie)).customer === null && shop.listOrders().length === 1);
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
