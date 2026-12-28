// The shop: open and closed, promotions from the card, the CCTV list, and orders paid by sending MoMo or a bank transfer.
// Run: npx tsx scripts/shop-pay-test.ts
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.HOTSPOTPRO_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hotspotpro-shoppay-"));
process.env.HOTSPOTPRO_RADIUS = "off";
let passed = 0, failed = 0;
const check = (name: string, ok: boolean, detail: unknown = "") => { if (ok) passed += 1; else failed += 1; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  ${JSON.stringify(detail)?.slice(0, 400)}`}`); };

(async () => {
  globalThis.fetch = (async () => new Response("{}")) as typeof fetch;
  const shop = await import("../src/server/shop");
  const al = await import("../src/server/shopAlerts");
  const cu = await import("../src/server/shopCustomers");
  const site = await import("../src/server/siteSettings");
  const { SHOP_MODELS } = await import("../src/server/shopModels");
  const HEX = "sp_start_hex", item = () => shop.publicShop().products.find((p) => p.id === HEX)!;

  // Open and closed
  const others = () => JSON.stringify({ ...site.siteView().nav, shop: 0 });
  const was = others();
  shop.setShopOpen(false);
  check("closed: the shop is closed and takes no order; the rest of the menu stays", !shop.shopOpen() && !shop.publicShop().open && "error" in shop.placeOrder({ items: [] }) && others() === was);
  shop.setShopOpen(true);
  check("open again", shop.shopOpen() && others() === was);

  // The list
  const ids = SHOP_MODELS.map((p) => p.id);
  check("every id is used once", new Set(ids).size === ids.length, ids.filter((x, i) => ids.indexOf(x) !== i));
  for (const [brand, least] of [["Hikvision", 90], ["Dahua", 60], ["Leviton", 1], ["Molex", 1], ["D-Link", 1]] as const) {
    const mine = SHOP_MODELS.filter((p) => p.brand === brand);
    check(`${brand}: listed without a price, every one with a real category`, mine.length >= least && mine.every((p) => p.starter && !p.price && p.description && (shop.SHOP_CATEGORIES as readonly string[]).includes(p.category)), mine.length);
  }
  const cctv = SHOP_MODELS.filter((p) => p.brand === "Hikvision" || p.brand === "Dahua");
  check("Hikvision and Dahua: all but 12 have the maker's photo", cctv.length === 164 && cctv.filter((p) => p.photoUrl).length === 152, cctv.filter((p) => !p.photoUrl).map((p) => p.id));
  check("every photo in the list is on the site", SHOP_MODELS.every((p) => !p.photoUrl || fs.existsSync(path.join(process.cwd(), "../frontend/public", p.photoUrl))));

  // Promotions
  check("no promotion on an item without a price", "error" in shop.setPromo(HEX, 10, ""));
  shop.setPrice(HEX, 1000);
  check("a promotion must be lower than the price, and not over already", "error" in shop.setPromo(HEX, 1000, "") && "error" in shop.setPromo(HEX, 0, "") && "error" in shop.setPromo(HEX, 800, "2020-01-01") && item().price === 1000);
  shop.setPromo(HEX, 800, "");
  check("buyers see the promotion price and the real price", item().price === 800 && item().oldPrice === 1000 && item().promo === true, item());
  shop.setPromo(HEX, 750, "2099-01-31");
  check("changed, with a last day", item().price === 750 && item().promoUntil === "2099-01-31");
  shop.setPromo(HEX, "", "");
  check("ended: back to the real price, nothing crossed out", item().price === 1000 && !item().oldPrice && !item().promo, item());

  // Where to send money
  check("nothing set: no such way to pay, and asking for it is refused", !shop.publicShop().payTo.length);
  const buy = (pay: string, who?: { customerId: string; device: string }) => shop.placeOrder({ name: "Ama", phone: "0240000000", region: "Accra", address: "Street 1", items: [{ productId: HEX, qty: 1 }], pay }, who);
  check("ordering that way while it is not set is refused", "error" in buy("momo"));
  check("a number without a name or network is refused", "error" in shop.saveShopPay({ momo: { number: "0244000000" } }) && "error" in shop.saveShopPay({ bank: { account: "123456789" } }) && "error" in shop.saveShopPay({ momo: { number: "abc", network: "MTN", name: "X" } }));
  shop.saveShopPay({ momo: { number: "0244 000 000", network: "MTN", name: "Shop Ltd" } });
  check("set: buyers can choose MoMo, not bank; the number itself is not in the public list", String(shop.publicShop().payTo) === "momo" && !JSON.stringify(shop.publicShop()).includes("0244 000 000") && "error" in buy("bank"));

  // An order
  const acc = cu.openShopAccount({ name: "Ama", phone: "+233240000000", reach: "sms" }, null) as { customer: { id: string }; device: string };
  const r = buy("momo", { customerId: acc.customer.id, device: acc.device }); if ("error" in r) throw new Error(r.error);
  const now = () => shop.listOrders().find((o) => o.id === r.order.id)!, view = () => shop.transferView(now())!;
  check("the order waits for the money and shows where to send it", view().state === "waiting" && view().to?.name === "Shop Ltd" && view().total === 1000 && al.dueBy(now()) === null);
  check("My account has the way back to it", cu.historyOf(acc as never)[0]?.payId === r.order.id);
  check("a transaction ID is needed", "error" in shop.sayTransferSent(r.order.id, "") && "error" in shop.sayTransferSent(r.order.id, "<b>") && "error" in shop.sayTransferSent("nope", "123456"));
  shop.sayTransferSent(r.order.id, " 1234 5678 ");
  check("said to be sent is not paid", view().state === "checking" && now().payment?.status === "pending" && view().reference === "1234 5678");
  check("the super admin is told to check, the buyer's invoice says it is sent", al.orderWords(now()).sms.includes("CHECK YOUR MOMO") && !al.orderWords(now()).sms.includes("Collect"), al.orderWords(now()).sms);
  al.saveOrderAlerts({ whatsapp: "+233244000001" });
  check("the WhatsApp invoice has the ID and does not say paid", decodeURIComponent(al.invoiceLink(now())).includes("transaction ID 1234 5678") && !/\bPAID\b/.test(decodeURIComponent(al.invoiceLink(now()))), al.invoiceLink(now()));
  shop.setOrderStatus(r.order.id, "delivered");
  check("marking it delivered does not mark the money received", now().payment?.method === "transfer" && now().payment?.status === "pending" && now().payment?.reference === "1234 5678");
  shop.setOrderStatus(r.order.id, "new");
  const two = buy("momo"); if ("error" in two) throw new Error(two.error);
  shop.sayTransferSent(two.order.id, "12345678");
  const list = shop.listOrders();
  check("the same transaction ID on two orders is pointed out", shop.sameReference(now(), list) === two.order.number && shop.sameReference(list.find((o) => o.id === two.order.id)!, list) === r.order.number);
  shop.checkTransfer(r.order.id, false);
  check("not found: the buyer is asked again", view().state === "missing" && view().reference === "1234 5678" && !!view().to);
  shop.sayTransferSent(r.order.id, "99998888");
  shop.checkTransfer(r.order.id, true);
  check("received: paid, to deliver, and the number is no longer shown", view().state === "paid" && !view().to && now().payment?.amount === 1000 && !!al.dueBy(now()) && al.orderWords(now()).sms.includes("PAID"));
  shop.sayTransferSent(r.order.id, "77776666");
  check("a paid order cannot be changed by the buyer", now().payment?.reference === "99998888" && view().state === "paid");
  shop.setOrderStatus(two.order.id, "cancelled");
  check("a cancelled order takes no money", shop.transferView(shop.listOrders().find((o) => o.id === two.order.id)!)?.state === "cancelled" && "error" in shop.sayTransferSent(two.order.id, "55554444"));
  const cod = buy("delivery"); if ("error" in cod) throw new Error(cod.error);
  check("pay on delivery is as before, and has nothing to check", cod.order.payment?.method === "delivery" && shop.transferView(cod.order) === null && "error" in shop.checkTransfer(cod.order.id, true));
  shop.setOrderStatus(cod.order.id, "delivered");
  check("pay on delivery: delivered is paid", shop.listOrders().find((o) => o.id === cod.order.id)?.payment?.status === "paid");
  shop.saveShopPay({});
  check("emptied: the way to pay is gone", !shop.publicShop().payTo.length);
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
