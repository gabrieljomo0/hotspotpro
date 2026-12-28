// Our team (publish, archive, photos) and the ready plans: what is on the invoice and what is kept apart.
// Run: npx tsx scripts/builders-plans-test.ts
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.HOTSPOTPRO_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hotspotpro-builders-"));
process.env.HOTSPOTPRO_RADIUS = "off";
let passed = 0, failed = 0;
const check = (name: string, ok: boolean, detail: unknown = "") => { if (ok) passed += 1; else failed += 1; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  ${JSON.stringify(detail)?.slice(0, 300)}`}`); };

(async () => {
  const team = await import("../src/server/builders");
  const site = await import("../src/server/siteSettings");
  const plan = await import("../src/server/hotspotPlan");
  const packs = await import("../src/server/planPackages");
  const { setPlatformSettings } = await import("../src/server/store");
  const image = await import("../src/routes/api/site-image/route");
  const route = await import("../src/routes/api/super/builders/route");

  // Our team
  const shown = () => site.publicSite().builders;
  const photoStatus = async (id: string) => (await image.GET(new Request(`http://x/api/site-image?builder=${id}`))).status;
  const photo = `data:image/png;base64,${Buffer.from("test picture").toString("base64")}`;
  check("only the super admin can open or change it", (await route.GET(new Request("http://x/"))).status >= 401 && (await route.POST(new Request("http://x/", { method: "POST", body: "{}" }))).status >= 401);
  check("a name and what they do are needed", "error" in team.saveBuilder({ role: "Developer" }) && "error" in team.saveBuilder({ name: "Ama" }));
  check("a bad link or picture is refused", "error" in team.saveBuilder({ name: "A", role: "B", link: "javascript:alert(1)" }) && "error" in team.saveBuilder({ name: "A", role: "B", photo: "data:image/svg+xml;base64,AAAA" }));
  const made = team.saveBuilder({ name: "Ama", role: "Developer", work: "Built the map", qualifications: "BSc", link: "example.com/ama", photo });
  if (!("builder" in made)) throw new Error("not saved");
  const id = made.builder.id;
  check("a new person starts as a draft, not on the landing page", made.builder.status === "draft" && !shown().length && (await photoStatus(id)) === 404);
  team.setBuilderStatus(id, "published");
  check("published: on the landing page with a photo address, not the picture itself", shown()[0]?.qualifications === "BSc" && shown()[0]?.link === "https://example.com/ama" && !JSON.stringify(shown()).includes("base64") && (await photoStatus(id)) === 200, shown());
  team.saveBuilder({ ...made.builder, work: "Built the map and the shop" });
  check("changing them keeps them published", shown()[0]?.work === "Built the map and the shop");
  const b = team.saveBuilder({ name: "Kofi", role: "Engineer", publish: true });
  team.moveBuilderUp("builder" in b ? b.builder.id : "");
  check("save and publish in one go, and the order can be changed", shown().map((p) => p.name).join() === "Kofi,Ama", shown());
  team.setBuilderStatus(id, "archived");
  check("archived: off the landing page, photo too, still in the super admin", shown().length === 1 && (await photoStatus(id)) === 404 && team.listBuilders().length === 2);
  check("an unknown status changes nothing", team.setBuilderStatus(id, "boss") === null);

  // Ready plans
  site.saveSite({ planPrices: { ...site.DEFAULT_PLAN_PRICES, router: 1000, accessPoint: 500, outdoorAccessPoint: 800, starlinkMini: 2000, starlinkStandard: 4000, p2pLink: 300, poe: 50, patchCable: 10, setupFee: 700, installPerAp: 90, polePerAp: 60, transport: 40 } });
  const open = plan.publicPlan();
  if (!open.open) throw new Error("plan closed");
  const from = Object.fromEntries(open.packages.map((k) => [k.id, k.from]));
  // cable run 30 m × 6 = 180, short cables 3 × 10 = 30
  check("home, mini and standard plans add up from the equipment prices", from.pk_homemini === 3760 && from.pk_homestd === 5760 && from.pk_mini === 4060 && from.pk_std1 === 6060, from);
  check("every setup is a full set of its own, so the price doubles with two", from.pk_std2 === 2 * 6060 && from.pk_std4 === 4 * 6060 && from.pk_stdmore === 5 * 6060 && open.packages.find((k) => k.id === "pk_stdmore")?.chooseAps === true, from);
  const std = packs.planPackages(site.siteView().planPrices).packages.find((k) => k.id === "pk_stdmore")!;
  const six = packs.packageLines(std, 6, site.siteView().planPrices, { subscriptionId: "sub_500" });
  const qty = (t: string) => six.lines.find((l) => l.item.includes(t))?.qty;
  check("6 setups: 6 Starlinks with 6 subscriptions, 6 routers, no link devices or switches", qty("Standard kit") === 6 && qty("subscription") === 6 && qty("MikroTik") === 6 && six.summary.links === 0 && six.summary.switches === 0, six);
  const OFF = /install|setup and|pole|transport/i;
  check("service charge, poles and transport are not items to pick", !open.catalog.some((c) => c.base && OFF.test(c.name)) && open.separate.length === 4);
  const who = { location: "Town", region: "Region", name: "Test", phone: "0240000000" };
  const invoices = [{ mode: "package", packageId: "pk_std2" }, { typeId: "pt_estate", users: 60, choices: { place: "outdoor", poles: true } }, { mode: "custom", items: [{ key: "base:router", qty: 1 }, { key: "base:setup", qty: 1 }] }].map((x) => plan.createEstimate({ ...x, ...who }));
  check("no kind of invoice charges them, and each one names them apart", invoices.every((r) => "estimate" in r && !!r.estimate && !r.estimate.lines.some((l) => OFF.test(l.item)) && r.estimate.separate?.length === 4 && Math.abs(r.estimate.lines.reduce((s, l) => s + l.total, 0) - r.estimate.total) < 0.01), invoices);
  // Build my own setup
  const { listProducts } = await import("../src/server/shop");
  const parts = plan.publicPlan(true);
  const cudy = listProducts().find((s) => s.brand === "Cudy" && s.category === "Routers")!;
  if (!parts.open) throw new Error("plan closed");
  check("the makes with routers and access points can be chosen, camera makes can't", ["Cudy", "Ruijie Reyee", "MikroTik"].every((m) => open.makes.includes(m)) && !open.makes.includes("Hikvision"), open.makes);
  check("the long list comes only when asked for, with items that have no price yet", open.parts === undefined && parts.parts!.some((c) => c.key === `shop:${cudy.id}` && c.brand === "Cudy" && c.price === 0) && !parts.parts!.some((c) => /^pole/i.test(c.name)));
  const own = plan.createEstimate({ mode: "custom", make: "Cudy", users: 40, items: [{ key: "base:router", qty: 1 }, { key: `shop:${cudy.id}`, qty: 2, price: 1 }], choices: { place: "both", when: "month", budget: 9000, notes: "Two floors" }, ...who });
  const e = "estimate" in own ? own.estimate : undefined;
  check("an own setup keeps the items without a price, on request and out of the total", e?.typeName === "Own Cudy setup" && e.total === 1000 && e.lines.length === 2 && e.lines[1]!.price === 0 && e.lines[1]!.qty === 2, own);
  check("and what they told us: users, place, when, budget and notes", e?.users === 40 && e.choices?.place === "both" && e.choices.when === "month" && e.choices.budget === 9000 && e.choices.notes === "Two floors", e);
  check("a make we don't have and unknown items are refused", (() => { const r = plan.createEstimate({ mode: "custom", make: "<b>", items: [{ key: "base:router", qty: 1 }], ...who }); return "estimate" in r && r.estimate?.typeName === "Own setup"; })() && "error" in plan.createEstimate({ mode: "custom", items: [{ key: "shop:nope", qty: 1 }], ...who }));
  const old = { id: "pk_old1", name: "Old", description: "", aps: 1, lines: [{ key: "base:router", qty: 1, per: "job" as const }, { key: "base:setup", qty: 1, per: "job" as const }] };
  setPlatformSettings({ planPackages: [old] });
  const prices = site.siteView().planPrices;
  check("a setup saved before this drops those charges and can still be saved", packs.planPackages(prices).packages[0]!.lines.length === 1 && "packages" in packs.savePackages([old], prices));
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
