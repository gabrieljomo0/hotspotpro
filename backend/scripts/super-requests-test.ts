// Super admin → Requests: everything that waits, from every page, in one list, and the tick-off.
// Run: npx tsx scripts/super-requests-test.ts
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.HOTSPOTPRO_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hotspotpro-requests-"));
process.env.HOTSPOTPRO_RADIUS = "off";
let passed = 0, failed = 0;
const check = (name: string, ok: boolean, detail: unknown = "") => { if (ok) passed += 1; else failed += 1; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  ${JSON.stringify(detail).slice(0, 500)}`}`); };

(async () => {
  const store = await import("../src/server/store");
  const shop = await import("../src/server/shop");
  const { requestItems } = await import("../src/server/superRequests");
  const now = Date.now(), DAY = 86400000, iso = (d: number) => new Date(now + d * DAY).toISOString();
  check("an empty platform has nothing waiting", requestItems(now).length === 0);
  const t = store.createTenant({ name: "Ama WiFi", ownerAccountId: null });
  store.updateTenant(t.id, { referralWithdrawals: [{ id: "w1", at: iso(-2), amount: 50, method: "MTN MoMo", account: "0240000000", accountName: "Ama", status: "pending" }, { id: "w2", at: iso(-9), amount: 20, method: "MTN MoMo", account: "0240000000", accountName: "Ama", status: "paid" }] });
  store.withTenant(t.id, () => store.setState("paymentGatewayRequests", [{ id: "g1", gatewayName: "PesaPal", reason: "Kenya", requestedAt: "07 Dec 2026" }], "test"));
  const est = (id: string, valid: number) => ({ id, number: `EST-${id}`, createdAt: iso(valid - 14), validUntil: iso(valid), name: "Kofi", phone: "0241111111", location: "Tema", region: "Accra", typeId: "x", typeName: "Hostel", users: 40, lines: [], total: 900 });
  store.setPlatformSettings({
    estimates: [est("e1", 10), est("e2", -1)],
    installerApps: [{ id: "i1", name: "Yaw", phone: "0242222222", region: "Ashanti", brands: ["MikroTik"], status: "pending", createdAt: iso(-1) }],
    ispSubs: [{ id: "s1", key: "k", providerId: "starlink", accountNumber: "ACC-1", name: "Esi", phone: "0243333333", monthlyBill: 300, paidUntil: iso(20).slice(0, 10), autoRenew: false, months: 1, createdAt: iso(-30), payments: [{ reference: "r1", at: iso(-1), months: 1, bill: 300, fee: 15, total: 315, currency: "GHS", channel: "card", auto: false }, { reference: "r0", at: iso(-31), months: 1, bill: 300, fee: 15, total: 315, currency: "GHS", channel: "card", auto: false, forwardedAt: iso(-30) }] }],
  } as never);
  shop.setPrice("sp_start_hex", 500);
  const placed = shop.placeOrder({ name: "Abena", phone: "0244444444", region: "Accra", address: "Street 1", items: [{ productId: "sp_start_hex", qty: 2 }] });
  const waiting = () => requestItems().filter((r) => r.waiting).map((r) => r.kind).sort().join();
  check("one of each kind waits; paid, forwarded and expired ones do not", waiting() === "estimate,gateway,installer,isp,order,withdrawal", requestItems());
  const items = requestItems();
  check("every key is different and every date can be read", new Set(items.map((i) => i.key)).size === items.length && items.every((i) => Number.isFinite(Date.parse(i.at))), items.map((i) => [i.key, i.at]));
  check("the waiting ones come first", items.findIndex((i) => !i.waiting) === 6);
  check("an ISP bill shows what to pay the provider, not what the customer paid", items.find((i) => i.kind === "isp" && i.waiting)?.amount === 300);
  if ("order" in placed) shop.setOrderStatus(placed.order.id, "confirmed");
  store.setPlatformSettings({ handledRequests: ["estimate:e1", `${t.id}:g1`] });
  check("confirming and ticking off takes them off the waiting list", waiting() === "installer,isp,withdrawal", waiting());
  check("they are kept as done", requestItems().find((r) => r.key === "estimate:e1")?.state === "Done" && requestItems().find((r) => r.kind === "order")?.state === "Confirmed");
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
