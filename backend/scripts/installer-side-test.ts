// The installer's side: their own invoices, adverts on a captive portal (own, and HotspotPro's only when accepted),
// and what the owner of a business that was set up for them may use.
// Run: npx tsx scripts/installer-side-test.ts
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hotspotpro-installer-"));
process.env.HOTSPOTPRO_DATA_DIR = dir;
process.env.HOTSPOTPRO_RADIUS = "off";
delete process.env.SUPABASE_URL;
let passed = 0, failed = 0;
const check = (name: string, ok: boolean, detail: unknown = "") => { if (ok) passed += 1; else failed += 1; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  ${JSON.stringify(detail)}`}`); };

(async () => {
  const st = await import("../src/server/store");
  const inv = await import("../src/server/ownInvoices");
  const ads = await import("../src/server/portalAds");
  const ann = await import("../src/server/announcements");
  const ia = await import("../src/server/installerAccess");
  const access = await import("../src/server/access");
  const { setFeatureReleased } = await import("../src/server/features");
  const { portalDesign } = await import("../src/server/hotspotPages");
  const PIC = "data:image/jpeg;base64,/9j/4AAQ";
  const a = st.createTenant({ name: "A", ownerAccountId: "o" }).id, b = st.createTenant({ name: "B", ownerAccountId: "p" }).id;
  const inA = <T,>(fn: () => T) => st.withTenant(a, fn), inB = <T,>(fn: () => T) => st.withTenant(b, fn);
  type S = Parameters<typeof access.canRead>[0];
  const owner = { role: "admin", sub: "o", tid: a, email: "o@x.test", exp: 0 } as unknown as S;

  // Invoices
  const line = { item: "MikroTik hAP ax2", qty: 2, price: 1500.5 }, good = { customer: "Ama", phone: "0240000000", lines: [line, { item: "Labour", qty: 1, price: "300" }], discount: 1 };
  inA(() => {
    check("details come first", "error" in inv.saveInvoice(good, "t"));
    const me = { business: "Kojo Networks", name: "Kojo", phones: ["0240000001", "", "+233 20 000 0002"], currency: "GHS" };
    check("a business name and a real phone number are needed", [{ ...me, business: " " }, { ...me, phones: [] }, { ...me, phones: ["abc"] }, { ...me, logo: "data:text/html;base64,AA" }].every((x) => "error" in inv.saveInvoiceProfile(x, "t")));
    check("details are saved", "ok" in inv.saveInvoiceProfile(me, "t") && inv.invoiceBook().profile!.phones.length === 2);
    const bad = [{ customer: "" }, { lines: [] }, { lines: [{ ...line, price: "" }] }, { lines: [{ ...line, price: null }] }, { lines: [{ ...line, qty: 0 }] }, { lines: [{ ...line, item: " " }] }, { discount: 99999 }, { discount: -1 }, { id: "nope" }];
    check("unfinished invoices are refused", bad.every((x) => "error" in inv.saveInvoice({ ...good, ...x }, "t")));
    const one = inv.saveInvoice(good, "t") as { invoice: import("../src/server/ownInvoices").OwnInvoice };
    check("the total is worked out here", one.invoice.total === 3300 && one.invoice.number === "INV-0001", one);
    const edited = inv.saveInvoice({ ...good, id: one.invoice.id, discount: 0, total: 5 }, "t") as typeof one;
    check("editing keeps its number", edited.invoice.number === "INV-0001" && edited.invoice.total === 3301 && inv.invoiceBook().list.length === 1);
    inv.deleteInvoice(one.invoice.id, "t");
    check("a deleted invoice's number is not used again", (inv.saveInvoice(good, "t") as typeof one).invoice.number === "INV-0002");
    check("not in the lists every screen loads", !access.canRead(owner, "ownInvoices") && !access.canWrite(owner, "ownInvoices") && !access.canRead(owner, "portalAds") && !access.canWrite(owner, "portalAds"));
  });
  check("another business sees none of it", inB(() => inv.invoiceBook().list.length === 0 && !inv.invoiceBook().profile));

  // Adverts
  const shown = (ip: string) => inA(() => portalDesign(null, ip).adverts.map((x) => x.text));
  inA(() => {
    st.setState("routers", [{ ip: "10.7.0.1", name: "One" }, { ip: "10.7.0.2", name: "Two" }], "t");
    check("bad adverts are refused", [[{ text: "" }], [{ text: "x", image: "http://x" }], [{ text: "x", until: "soon" }], [{ text: "x", routers: ["10.9.9.9"] }], Array(6).fill({ text: "x" }), "x"].every((x) => "error" in ads.savePortalAds(x, "t")));
    ads.savePortalAds([{ text: "Everywhere", image: PIC }, { text: "Only two", routers: ["10.7.0.2"] }, { text: "Off", on: false }, { text: "Over", until: "2020-01-01" }], "t");
  });
  setFeatureReleased("portal-ads", false, "t");
  check("none while the feature is switched off", shown("10.7.0.1").length === 0);
  setFeatureReleased("portal-ads", true, "t");
  check("each router shows its own", shown("10.7.0.1").join() === "Everywhere" && shown("10.7.0.2").join() === "Everywhere,Only two", [shown("10.7.0.1"), shown("10.7.0.2")]);
  check("another business shows none", inB(() => portalDesign(null, "10.7.0.1").adverts.length === 0));
  const post = (kind: string, title: string) => { const f = ann.clean({ kind, title, onPortals: true }); if ("error" in f) throw new Error(f.error); ann.createAnnouncement(f, "t"); };
  post("advert", "HotspotPro advert"); post("maintenance", "Short stop tonight");
  const seen = (id: string) => st.withTenant(id, () => ann.liveFor("portal", id).map((x) => x.title));
  check("HotspotPro's adverts stay away until accepted, notices do not", !seen(a).includes("HotspotPro advert") && seen(a).includes("Short stop tonight"), seen(a));
  inA(() => ads.acceptPlatformAds(true, "t"));
  check("accepted: that business only", seen(a).includes("HotspotPro advert") && !seen(b).includes("HotspotPro advert"));
  inA(() => ads.savePortalAds([], "t"));
  check("changing their own adverts keeps the answer", ads.acceptsPlatformAds(a));
  inA(() => ads.acceptPlatformAds(false, "t"));
  check("and it can be taken back", !seen(a).includes("HotspotPro advert"));

  // A business set up for its owner
  const may = (key: string, extra = {}) => access.canWrite({ ...owner, ...extra } as S, key);
  check("somebody's own business is not limited", inA(() => may("captivePortalConfigs") && may("agents")));
  st.updateTenant(a, { installerId: "inst", handover: "setup", clientOff: ["agents", "money", "customers"] });
  check("nothing is limited while it is being built", ia.clientOffOf(st.getTenant(a)).length === 0);
  st.updateTenant(a, { handover: "done" });
  const off = ia.clientOffOf(st.getTenant(a));
  check("Configuration and what was kept back cannot be saved", inA(() => !may("captivePortalConfigs") && !may("agents") && may("packages") && may("vouchers")));
  check("the installer still can", inA(() => may("captivePortalConfigs", { via: "installer" }) && may("agents", { via: "installer" })));
  const no = (m: string, p: string, body?: unknown) => ia.clientBlock(m, p, body, off) !== null;
  check("the requests behind them are refused too", no("GET", "/api/reports/sales") && no("GET", "/api/payments") && no("POST", "/api/customers/action") && no("POST", "/api/agents/wallet") && no("POST", "/api/routers/jobs", { action: "kick-user" }));
  check("the rest still works", !no("GET", "/api/payments/info") && !no("POST", "/api/vouchers/action") && !no("POST", "/api/routers/jobs", { action: "reboot" }) && !no("POST", "/api/routers/jobs", { action: "sync-vouchers" }));
  check("router set-up never", no("POST", "/api/provision") && no("POST", "/api/routers/jobs", { action: "set-dns" }) && ia.clientBlock("POST", "/api/provision") !== null);
  check("at least one part is left, unknown names are dropped", ia.cleanClientOff(Object.keys(ia.CLIENT_PERM_NAMES)) === null && ia.cleanClientOff("x") === null && ia.cleanClientOff(["agents", "gateway"])?.join() === "agents");

  // Being let in again after handing over
  st.saveAccount({ id: "inst", email: "i@x.test", name: "Inst", role: "admin", tenantId: b, passwordHash: "", createdAt: new Date().toISOString() } as unknown as Parameters<typeof st.saveAccount>[0]);
  const app = (status: string) => st.setPlatformSettings({ installerApps: [{ id: "ia", accountId: "inst", name: "Inst", phone: "0", region: "x", brands: [], status, createdAt: "" }] } as unknown as Parameters<typeof st.setPlatformSettings>[0]);
  const at = new Date(Date.now() - 60000).toISOString(), mode = () => ia.installerMode("inst", a), T = () => st.getTenant(a)!;
  st.updateTenant(a, { handedOverAt: at, support: { mode: "edit", untilMs: null, grantedAt: at } });
  app("approved");
  check("access that handing over used to leave open is closed", mode() === null);
  const wrong = (c: string) => (c === "111111" ? "222222" : "111111");
  let code = ia.newSupportCode(a);
  for (let i = 0; i < 5; i++) ia.tryCode(T(), wrong(code));
  check("five wrong codes end the request", ia.waitingCode(T()) === null && ia.tryCode(T(), code) !== null && mode() === null);
  code = ia.newSupportCode(a);
  st.updateTenant(a, { supportCode: { ...T().supportCode!, untilMs: Date.now() - 1 } });
  check("a code runs out", ia.tryCode(T(), code) !== null && mode() === null);
  code = ia.newSupportCode(a);
  check("the right one opens it", ia.tryCode(T(), code) === null && mode() === "edit" && ia.waitingCode(T()) === null);
  app("rejected");
  check("not for somebody who is no longer approved", mode() === null && !ia.mayInstall("inst"));
  app("approved");
  st.updateTenant(a, { support: { ...T().support!, untilMs: Date.now() - 1 } });
  check("and it closes by itself", mode() === null);

  console.log(`\n${passed} passed, ${failed} failed`);
  fs.rmSync(dir, { recursive: true, force: true });
  process.exit(failed ? 1 : 0);
})();
