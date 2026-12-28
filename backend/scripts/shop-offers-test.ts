// The Shop's models, promotions, online discount and bundles, and what they do to orders, stock and estimates.
// Run: npx tsx scripts/shop-offers-test.ts
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.HOTSPOTPRO_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hotspotpro-offers-"));
process.env.HOTSPOTPRO_RADIUS = "off";
let passed = 0, failed = 0;
const check = (name: string, ok: boolean, detail: unknown = "") => { if (ok) passed += 1; else failed += 1; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  ${JSON.stringify(detail).slice(0, 300)}`}`); };
const day = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);

(async () => {
  const shop = await import("../src/server/shop");
  const plan = await import("../src/server/hotspotPlan");
  const { SHOP_MODELS } = await import("../src/server/shopModels");
  const { SUGGESTED } = await import("../src/server/shopCatalog");
  const { platformSettings, setPlatformSettings } = await import("../src/server/store");
  const buyer = { name: "Test", phone: "0240000000", region: "Accra", address: "Street 1" };
  const order = (...items: Array<[string, number]>) => shop.placeOrder({ ...buyer, items: items.map(([productId, qty]) => ({ productId, qty })) });
  const get = (id: string) => shop.listProducts().find((p) => p.id === id)!;
  const seen = (id: string) => shop.publicShop().products.find((p) => p.id === id)!;
  const edit = (id: string, more: Record<string, unknown>) => shop.saveProduct({ ...get(id), photoUrl: undefined, ...more });

  // The models
  const ids = shop.listProducts().map((p) => p.id);
  check("every id is different", new Set(ids).size === ids.length);
  check("every photo is on the site", shop.listProducts().every((p) => !p.photoUrl || fs.existsSync(path.join("../frontend/public", p.photoUrl))), shop.listProducts().filter((p) => p.photoUrl && !fs.existsSync(path.join("../frontend/public", p.photoUrl))).map((p) => p.photoUrl));
  check("every bundle is made of items that exist", SHOP_MODELS.every((m) => (m.bundle ?? []).every((b) => ids.includes(b.productId))));
  check("every maker is there, and nothing is on sale by itself", ["MikroTik", "Ruijie Reyee", "Cudy", "Ubiquiti", "Starlink", "TP-Link", "Tenda", "Grandstream"].every((b) => SHOP_MODELS.filter((m) => m.brand === b).length >= 20) && SHOP_MODELS.every((m) => m.starter && !seen(m.id).inStock && seen(m.id).price === 0));
  check("every suggested price belongs to a model", Object.keys(SUGGESTED).every((k) => get(`sp_m_${k}`)?.price === SUGGESTED[k]));
  edit("sp_m_tp-er605", { keepStarter: true, name: "ER605 mine", price: "" });
  check("correcting an item keeps its suggested price as a suggestion", get("sp_m_tp-er605").price === 850 && !!get("sp_m_tp-er605").starter && seen("sp_m_tp-er605").price === 0);
  const ap = "sp_m_cu-ap3000-2-0", router = "sp_m_cu-wr3000-3-0";
  check("a model with no price cannot be ordered", "error" in order([ap, 1]));
  edit(ap, { keepStarter: true, show: false });
  check("a model with no price can be hidden", !seen(ap));
  edit(ap, { keepStarter: true, show: true });
  const place = shop.listProducts().findIndex((p) => p.id === ap);
  edit(ap, { keepStarter: true, name: "Cudy AP3000 (new name)", description: "My words" });
  check("a model can be corrected before it has a price", get(ap).name === "Cudy AP3000 (new name)" && !!get(ap).starter && !seen(ap).inStock && seen(ap).description === "My words");
  check("an edited model keeps its place in the list", shop.listProducts().findIndex((p) => p.id === ap) === place);
  check("models nobody edited are not stored", !platformSettings().shopProducts!.some((p) => p.id === router) && platformSettings().shopProducts!.length < 40);
  check("typing a price puts it on sale", "product" in shop.setPrice(ap, 1000) && seen(ap).inStock && seen(ap).price === 1000);
  check("a price of 0 is refused", "error" in shop.setPrice(ap, 0));
  shop.setPrice(router, "500");
  check("a removed model stays gone", "ok" in shop.removeProduct("sp_m_cu-p5-2-0") && !get("sp_m_cu-p5-2-0"));
  check("a shop saved before the models keeps its own list and gets the models too", (() => {
    const keep = platformSettings().shopProducts!;
    setPlatformSettings({ shopProducts: [keep.find((p) => p.id === "sp_start_hex")!] });
    const now = shop.listProducts();
    const ok = now.filter((p) => p.id.startsWith("sp_start_")).length === 1 && now.some((p) => p.id === ap) && !now.some((p) => p.id === "sp_m_cu-p5-2-0");
    setPlatformSettings({ shopProducts: keep });
    return ok;
  })());

  // Promotions
  check("a promotion above the price is refused", "error" in edit(ap, { promoPrice: 1200 }));
  check("a promotion that ends before it starts is refused", "error" in edit(ap, { promoPrice: 800, promoFrom: day(3), promoUntil: day(1) }));
  check("an impossible date is refused", "error" in edit(ap, { promoPrice: 800, promoUntil: "2026-02-31" }) && "error" in edit(ap, { promoPrice: 800, promoUntil: "2026-13-45" }));
  edit(ap, { promoPrice: 800, promoUntil: day(0) });
  check("a running promotion shows the new and the old price, through its last day", seen(ap).price === 800 && seen(ap).oldPrice === 1000 && seen(ap).promoUntil === day(0), seen(ap));
  const o1 = order([ap, 2]);
  check("an order pays the promotion price", "order" in o1 && o1.order.total === 1600, o1);
  const est = plan.createEstimate({ mode: "custom", items: [{ key: `shop:${ap}`, qty: 3 }], location: "Town", region: "Region", name: "Test", phone: "0240000000", choices: { gps: { lat: 5.6037168, lng: -0.1869644, accuracy: 12.4 } } });
  check("an estimate uses it too, and keeps the phone's location", "estimate" in est && est.estimate!.total === 2400 && est.estimate!.choices?.gps?.lat === 5.60372, est);
  check("a wrong location is ignored", plan.readChoices({ gps: { lat: 200, lng: 1 } }).gps === undefined && plan.readChoices({ gps: { lat: "5", lng: 1 } }).gps === undefined);
  edit(ap, { promoPrice: 800, promoFrom: day(1), promoUntil: "" });
  check("before it starts the normal price holds", seen(ap).price === 1000 && !seen(ap).promo);
  edit(ap, { promoPrice: 800, promoFrom: "", promoUntil: day(-1) });
  check("after it ends the normal price is back", seen(ap).price === 1000 && !seen(ap).oldPrice);
  shop.setPrice(ap, 700);
  check("a new price below the promotion drops the promotion", get(ap).promoPrice === undefined && seen(ap).price === 700);
  shop.setPrice(ap, 1000);

  // Online discount
  check("a silly discount is refused", "error" in shop.saveOffer({ on: true, percent: 0 }) && "error" in shop.saveOffer({ on: true, percent: 95 }));
  shop.saveOffer({ on: true, percent: 10, minTotal: 1000, label: "Buy online" });
  const small = order([router, 1]), big = order([ap, 1], [router, 1]);
  check("the discount counts only from its smallest order", "order" in small && small.order.total === 500 && !small.order.discount);
  check("and comes off the whole order", "order" in big && big.order.subtotal === 1500 && big.order.discount?.amount === 150 && big.order.total === 1350, big);
  shop.saveOffer({ on: true, percent: 10, minTotal: "", until: day(-1) });
  const late = order([ap, 1]);
  check("not after its last day", "order" in late && late.order.total === 1000 && !shop.publicShop().offer);
  shop.saveOffer({ on: false, percent: 10 });

  // Bundles
  edit(ap, { stock: 5 });
  const made = shop.saveProduct({ name: "Pack", category: "Bundles", price: 2200, bundle: [{ productId: ap, qty: 2 }, { productId: router, qty: 1 }] });
  const pack = "product" in made ? made.product.id : "";
  check("a bundle shows what is in it and what it saves", seen(pack).parts?.length === 2 && seen(pack).oldPrice === 2500 && seen(pack).price === 2200, made);
  check("a bundle inside a bundle, twice the same item, or an unknown item is refused", [[{ productId: pack, qty: 1 }], [{ productId: ap, qty: 1 }, { productId: ap, qty: 1 }], [{ productId: "nope", qty: 1 }]].every((bundle) => "error" in shop.saveProduct({ name: "X", price: 5, bundle })));
  check("an item in a bundle cannot be removed", "error" in shop.removeProduct(ap));
  check("more bundles than the parts allow is refused", "error" in order([pack, 3]));
  check("so is a bundle plus too many of its part alone", "error" in order([pack, 2], [ap, 2]));
  const o2 = order([pack, 2], [ap, 1]);
  check("selling bundles takes their parts out of stock", "order" in o2 && get(ap).stock === 0 && !seen(pack).inStock, o2);
  if ("order" in o2) shop.setOrderStatus(o2.order.id, "cancelled");
  check("cancelling puts them back", get(ap).stock === 5 && seen(pack).inStock);

  // Any number of setups
  const { savePackages, planPackages } = await import("../src/server/planPackages");
  const site = await import("../src/server/siteSettings");
  const p = site.siteView().planPrices;
  const one = planPackages(p).packages[0]!;
  const many = savePackages(Array.from({ length: 60 }, (_, i) => ({ ...one, id: undefined, name: `Setup ${i}` })), p);
  check("60 ready-made setups can be saved", "packages" in many && many.packages.length === 60, many);
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
