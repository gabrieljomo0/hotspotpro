// The Shop's suggested items: shown without a price and not sold until the super admin accepts them; the Hotspot
// Plan says its prices are examples and names what is not priced. Run: npx tsx scripts/shop-starter-test.ts
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.HOTSPOTPRO_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hotspotpro-shop-"));
process.env.HOTSPOTPRO_RADIUS = "off";
let passed = 0, failed = 0;
const check = (name: string, ok: boolean, detail: unknown = "") => { if (ok) passed += 1; else failed += 1; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  ${JSON.stringify(detail).slice(0, 300)}`}`); };

(async () => {
  const shop = await import("../src/server/shop");
  const plan = await import("../src/server/hotspotPlan");
  const site = await import("../src/server/siteSettings");
  const buyer = { name: "Test", phone: "0240000000", region: "Accra", address: "Street 1" };
  const order = (productId: string) => shop.placeOrder({ ...buyer, items: [{ productId, qty: 1 }] });
  const all = shop.publicShop();
  check("suggested items show without a price and not in stock", all.products.length > 0 && all.products.every((p) => p.price === 0 && !p.inStock && p.soon));
  check("a suggested item cannot be ordered", "error" in order("sp_start_hex"));
  const row = shop.listProducts().find((p) => p.id === "sp_start_hex")!;
  shop.saveProduct({ ...row, photoUrl: undefined, keepStarter: true, show: false });
  shop.saveProduct({ ...row, photoUrl: undefined, keepStarter: true, show: true });
  check("hiding and showing it does not accept the price", "error" in order("sp_start_hex"));
  shop.saveProduct({ ...row, photoUrl: undefined, price: 1111 });
  const placed = order("sp_start_hex");
  check("once saved with a price it sells at that price", "order" in placed && placed.order.total === 1111, placed);
  check("the others are still not for sale", "error" in order("sp_start_rb4011"));
  const open = plan.publicPlan();
  check("the plan says its prices are examples and leaves unchecked shop items out", open.open && open.examplePrices === true && !open.catalog.some((c) => c.key === "shop:sp_start_rb4011") && open.catalog.some((c) => c.key === "shop:sp_start_hex"));
  check("the plan names the Starlink kit it has no price for", open.open && open.packages.every((p) => p.notPriced.some((n) => n.startsWith("Starlink"))));
  const made = plan.createEstimate({ mode: "package", packageId: "pk_std2", location: "Town", region: "Region", name: "Test", phone: "0240000000", choices: { routerProductId: "sp_start_hex" } });
  check("the invoice names what is not priced, and uses the chosen router", "estimate" in made && !!made.estimate && made.estimate.notPriced!.length === 2 && made.estimate.lines.some((l) => l.item === "MikroTik hEX"), made);
  shop.acceptStarterPrices();
  check("accepting the prices sells the suggested items, not the ones with no price", shop.publicShop().products.filter((p) => p.id.startsWith("sp_start_")).every((p) => p.inStock && p.price > 0) && shop.publicShop().products.some((p) => p.soon) && "order" in order("sp_start_rb4011"));
  site.saveSite({ planPrices: { ...site.DEFAULT_PLAN_PRICES, router: 1600 } } as never, "test");
  check("own prices are no longer called examples", site.examplePlanPrices() === false);
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
