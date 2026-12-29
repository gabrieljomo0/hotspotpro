// Device reviews, installers on the landing page, devices seen before (IP Binding) and the name on the login page.
// Run: npx tsx scripts/reviews-binding-test.ts
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hotspotpro-reviews-"));
process.env.HOTSPOTPRO_DATA_DIR = dir;
process.env.HOTSPOTPRO_RADIUS = "off";
delete process.env.SUPABASE_URL;
let passed = 0, failed = 0;
const check = (name: string, ok: boolean, detail: unknown = "") => { if (ok) passed += 1; else failed += 1; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  ${JSON.stringify(detail)}`}`); };

(async () => {
  const store = await import("../src/server/store");
  const rv = await import("../src/server/deviceReviews");
  const site = await import("../src/server/siteSettings");
  const { requestItems } = await import("../src/server/superRequests");

  // Landing page: installers are switched on once, then the super admin's choice stands.
  store.setPlatformSettings({ site: { nav: { installers: false, shop: false } }, shopLaunched: true });
  check("installers come on once, and nothing else changes", site.siteView().nav.installers === true && site.siteView().nav.shop === false, site.siteView().nav);
  site.showPart("installers", false);
  check("switched off afterwards, they stay off", site.siteView().nav.installers === false);
  site.showPart("installers", true);

  // Reviews
  const good = { device: "mikrotik HAP ax2", stars: 5, text: "Steady for a year in two hostels." };
  check("a review needs a device, stars and a reason", [{ ...good, device: " " }, { ...good, stars: 0 }, { ...good, stars: 6 }, { ...good, stars: 4.5 }, { ...good, text: "ok" }].every((x) => "error" in rv.saveReview("acc1", x)));
  check("a good one is taken", "ok" in rv.saveReview("acc1", good));
  check("nobody sees it before it is approved, and it waits under Requests", rv.publicReviews().length === 0 && requestItems().some((r) => r.kind === "review" && r.waiting));
  const first = rv.listReviews()[0];
  check("the shop's own spelling is used", first.device === "MikroTik hAP ax2", first.device);
  rv.decideReview(first.id, "approve");
  rv.saveReview("acc2", { ...good, stars: 2, text: "Wi-Fi was weak through two walls.<b>" });
  rv.decideReview(rv.listReviews().find((r) => r.accountId === "acc2")!.id, "approve");
  rv.saveReview("acc3", { device: "Some new box", stars: 5, text: "Works well for me so far." });
  rv.decideReview(rv.listReviews().find((r) => r.accountId === "acc3")!.id, "approve");
  const pub = rv.publicReviews(), hap = pub.find((d) => d.device === "MikroTik hAP ax2");
  check("average and count", hap?.average === 3.5 && hap.count === 2 && pub.length === 2, pub);
  check("no account ids and no tags go out", !JSON.stringify(pub).includes("acc") && !JSON.stringify(pub).includes("<b>"));
  rv.saveReview("acc1", { ...good, stars: 4 });
  check("changed: one per person, and it waits again", rv.listReviews().filter((r) => r.accountId === "acc1").length === 1 && rv.publicReviews().find((d) => d.device === "MikroTik hAP ax2")?.count === 1);
  const mine = rv.listReviews().find((r) => r.accountId === "acc1")!;
  check("only its writer can delete it", !rv.removeOwnReview("acc2", mine.id) && rv.removeOwnReview("acc1", mine.id));
  site.showPart("reviews", false);
  check("switched off: nothing shows and nothing is taken", rv.publicReviews().length === 0 && "error" in rv.saveReview("acc1", good));

  // Devices seen before
  const ws = await import("../src/server/wifiSignal");
  const nm = await import("../src/server/networkMap");
  const { bindingsFor } = await import("../src/server/ipBindings");
  const { portalDesign, portalLook } = await import("../src/server/hotspotPages");
  const a = store.createTenant({ name: "A", ownerAccountId: "o" }).id, b = store.createTenant({ name: "B", ownerAccountId: "p" }).id;
  const inA = <T,>(fn: () => T) => store.withTenant(a, fn);
  const IP = "10.7.0.1", TOKEN = "tok-binding-1234567", MIN = 60_000, now = Date.now();
  const M = (n: number) => `CC:00:00:00:00:0${n}`, SELF = "00:00:00:00:00:01";
  inA(() => store.setState("routers", [{ ip: IP, name: "Shop (RB951)", siteId: "s1", provisioningToken: TOKEN }], "t"));
  const report = (on: number[], signedIn: number[]) => [`s|${SELF}`, "p|ether1|1|1Gbps", `h|${SELF}|ether1`, ...on.map((n) => `h|${M(n)}|ether1`), ...on.map((n) => `l|${M(n)}|10.5.50.${n}|||Device-${n}`), ...signedIn.map((n) => `a|${M(n)}|V${n}|10.5.50.${n}`)].join("\n");
  inA(() => nm.recordLive(TOKEN, report([1, 2], [1]), now - 40 * MIN));
  inA(() => nm.recordLive(TOKEN, report([1], [1]), now));
  const seen = await ws.devicesSeen(a, IP, now);
  check("a device that never signed in is remembered after it left", seen.some((d) => d.mac === M(2) && d.name === "Device-2" && d.ip === "10.5.50.2"), seen);
  check("the router itself is not in the list", !seen.some((d) => d.mac === SELF));
  const on = inA(() => nm.devicesNow(TOKEN, now));
  check("only the one still there counts as connected, with its voucher", on.length === 1 && on[0].mac === M(1) && on[0].user === "V1", on);
  check("another router and another business see nothing", (await ws.devicesSeen(a, "10.7.0.2", now)).length === 0 && (await ws.devicesSeen(b, IP, now)).length === 0);
  await ws.flushSignals(now);
  ws.resetSignalsForTests();
  check("kept through a restart", (await ws.devicesSeen(a, IP, now)).length === 2);
  inA(() => nm.recordLive(TOKEN, report([1, 3], [1]), now + 6 * MIN));
  await ws.flushSignals(now + 6 * MIN);
  ws.resetSignalsForTests();
  check("and added to afterwards", (await ws.devicesSeen(a, IP, now + 6 * MIN)).length === 3);
  inA(() => store.setState("ipBindings", [{ id: "1", name: "x", type: "bypassed", mac: M(2), routerIp: IP, createdAtMs: now }], "t"));
  check("the binding of a device that is away goes to the router now", inA(() => bindingsFor(IP)).length === 1);

  // The name on the login page
  inA(() => { store.setState("branding", { businessName: "Ama Networks" }, "t"); store.setState("businessLocations", [{ id: "s1", name: "Kasoa" }], "t"); });
  const names = (config: object) => inA(() => { store.setState("captivePortalConfigs", { s1: config }, "t"); return [portalDesign(TOKEN, null).businessName, portalLook(TOKEN).title]; });
  const both = (config: object, want: string) => { const got = names(config); check(`${JSON.stringify(config)} shows ${want}`, got.every((x) => x === want), got); };
  both({ portalNameFrom: "router", businessNameOverride: "Typed" }, "Shop");
  both({ portalNameFrom: "site" }, "Kasoa");
  both({ portalNameFrom: "business" }, "Ama Networks");
  both({ portalNameFrom: "own", businessNameOverride: "Typed" }, "Typed");
  both({ businessNameOverride: "Typed" }, "Typed");
  both({}, "Shop (RB951)");
  both({ portalNameFrom: "nonsense" }, "Shop (RB951)");
  both({ portalNameFrom: "dns" }, "shop");
  inA(() => store.setState("routers", [{ ip: IP, name: "Shop", dnsName: "login.wifi", provisioningToken: TOKEN, siteId: "s1" }], "t"));
  both({ portalNameFrom: "dns" }, "login.wifi");

  fs.rmSync(dir, { recursive: true, force: true });
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
