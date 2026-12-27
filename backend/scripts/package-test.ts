// Packages: Hidden and Disabled do what the Packages page says, the login page shows the right ones in the
// right order, and a renamed package keeps its vouchers. Run: npx tsx scripts/package-test.ts
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hotspotpro-package-"));
process.env.HOTSPOTPRO_DATA_DIR = dir;
process.env.HOTSPOTPRO_RADIUS = "off";
const TOKEN = "a".repeat(40);
const pkg = (id: string, name: string, price: string, more = {}) => ({ id, name, price, durationValue: 1, durationUnit: "Days", downloadMbps: 5, uploadMbps: 5, fupValue: null, fupUnit: "GB", devices: 1, status: "Active", applyToAllSites: true, ...more });
const voucher = (code: string, packageName: string, more = {}) => ({ code, password: null, packageName, status: "Available", agentId: "", batchId: null, ...more });
fs.writeFileSync(path.join(dir, "db.json"), JSON.stringify({
  version: 2, tenants: { t1: { id: "t1", name: "Test WiFi", status: "active", createdAt: new Date().toISOString() } },
  data: { t1: { provisioning: {}, beats: {}, jobs: {}, outages: {}, outageLog: {}, usage: {}, nas: {}, nasLinks: {}, radiusSessions: {}, payments: [], smsLog: [], seq: 1, state: {
    routers: { value: [{ ip: "10.0.0.1", name: "One", provisioningToken: TOKEN }, { ip: "10.0.0.2", name: "Two", provisioningToken: "b".repeat(40) }], version: 1 },
    packages: { value: [
      pkg("p1", "Daily", "5"), pkg("p2", "Cheap", "2"), pkg("p3", "Hidden", "3", { status: "Hidden" }), pkg("p4", "Off", "4", { status: "Disabled" }),
      pkg("p5", "Star", "GH₵ 9", { featured: true }), pkg("p6", "Wired", "8", { hotspotEnabled: false }), pkg("p7", "New name", "6", { formerNames: ["Old name"], displayOrder: 3 }),
      pkg("p8", "Hidden two", "3", { status: "Hidden", applyToAllSites: false, routerIps: ["10.0.0.2"] }),
    ], version: 1 },
    voucherBatches: { value: [{ id: "b1", packageName: "Off", routerIps: ["10.0.0.1"] }], version: 1 },
    vouchers: { value: [voucher("HID1", "Hidden"), voucher("HID2", "Hidden two"), voucher("OFF1", "Off", { batchId: "b1" }), voucher("OLD1", "Old name"), voucher("DAY1", "Daily")], version: 1 },
  } } },
}));

let passed = 0, failed = 0;
const check = (name: string, ok: boolean, detail: unknown = "") => { if (ok) passed += 1; else failed += 1; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  ${JSON.stringify(detail).slice(0, 300)}`}`); };

(async () => {
  const store = await import("../src/server/store");
  const { findVoucher, list, soldOnLoginPage, voucherAllowedOnRouter } = await import("../src/server/packages");
  const { decide } = await import("../src/server/radius");
  const { localUserLines } = await import("../src/server/localUsers");
  const { createPurchase } = await import("../src/server/purchase");
  const config = await import("../src/routes/api/portal/config/route");
  await store.withTenant("t1", async () => {
    const login = (code: string) => decide(findVoucher(code), () => true, "AA:BB:CC:00:00:01");
    const fits = (code: string, ip: string) => { const v = findVoucher(code)!; return voucherAllowedOnRouter(v.batchId, v.packageName, ip); };
    check("a voucher of a hidden package still works", fits("HID1", "10.0.0.1") && login("HID1").ok, login("HID1"));
    check("a hidden package still keeps to its own router", !fits("HID2", "10.0.0.1") && fits("HID2", "10.0.0.2"));
    check("a voucher of a disabled package is refused at sign-in", !login("OFF1").ok, login("OFF1"));
    check("a voucher under the package's old name still works", login("OLD1").ok, login("OLD1"));
    const lines = localUserLines(TOKEN, "10.0.0.1").join("\n");
    const put = (code: string) => lines.includes(`user add name="${code}"`);
    check("the router gets the vouchers that work", put("HID1") && put("DAY1") && put("OLD1"));
    check("the router does not get a disabled package's vouchers", !put("OFF1"));
    const sold = list<never>("packages").filter((p) => soldOnLoginPage(p, "10.0.0.1")).map((p: { name: string }) => p.name);
    check("only packages on sale are offered on the login page", sold.join() === "Daily,Cheap,Star,New name", sold);
    const buy = await createPurchase({ packageId: "p6", phone: "0240000000", buyerType: "self", routerIp: "10.0.0.1" } as never);
    check("a package kept off the login page cannot be bought there", !buy.ok, buy);
  });
  const res = await store.withTenant("t1", async () => (config.GET as (r: Request) => Promise<Response>)(new Request(`http://x/api/portal/config?rt=${TOKEN}`)));
  const shown = ((await res.json()) as { packages?: { name: string; popular?: boolean }[] }).packages ?? [];
  check("the login page shows featured first, then the order, then the cheapest", shown.map((p) => p.name).join() === "Star,Cheap,Daily,New name" && shown[0]?.popular === true, shown);
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
