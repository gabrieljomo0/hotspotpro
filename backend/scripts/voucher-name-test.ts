// The name printed on vouchers (router, site, business or none), for the owner and for agents, and 4-character codes
// that always need their password on the login page.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.HOTSPOTPRO_DATA_DIR = mkdtempSync(join(tmpdir(), "hp-vname-"));
delete process.env.SUPABASE_URL;
let failed = 0;
const check = (name: string, ok: boolean, more?: unknown) => { if (!ok) failed += 1; console.log(`${ok ? "ok  " : "FAIL "} ${name}`, ok ? "" : JSON.stringify(more)); };

async function main() {
  const s = await import("../src/server/store");
  const auth = await import("../src/server/auth");
  const print = await import("../src/routes/api/vouchers/print-info/route");
  const login = await import("../src/routes/api/portal/voucher/route");
  const account = (id: string, tenantId: string, role: string) => s.saveAccount({ id, tenantId, role, name: id, email: `${id}@x.test`, createdAt: new Date().toISOString() } as never);
  const site = s.createTenant({ name: "Site", ownerAccountId: "root" });
  account("root", site.id, "superadmin");
  const t = s.createTenant({ name: "Shop", ownerAccountId: "own" });
  account("own", t.id, "admin");
  const token = "tok-vname-1234567890";
  await s.withTenant(t.id, async () => {
    const set = (key: string, value: unknown) => s.setState(key, value, "server");
    set("routers", [{ ip: "10.0.0.1", name: "Hall (hEX)", siteId: "s1", provisioningToken: token }, { ip: "10.0.0.2", name: "Annex" }]);
    set("businessLocations", [{ id: "s1", name: "Campus" }]);
    set("captivePortalConfigs", { "10.0.0.2": { businessNameOverride: "Annex WiFi" } });
    const cookie = `${auth.SESSION_COOKIE}=${auth.createSessionToken({ sub: "own", role: "admin", name: "own", tid: t.id } as never)}`;
    const info = async (branding: Record<string, unknown>) => {
      set("branding", { businessName: "Shop WiFi", ...branding });
      return (await print.GET(new Request("http://x.test/api/vouchers/print-info", { headers: { cookie } }))).json();
    };
    const first = await info({ showNameOnVouchers: true });
    check("the router's name unless another is chosen", first.use === "router", first);
    check("each router has its own, its site's and the business name", first.routers["10.0.0.1"].router === "Hall" && first.routers["10.0.0.1"].site === "Campus" && first.routers["10.0.0.1"].name === "Shop WiFi" && first.routers["10.0.0.2"].name === "Annex WiFi" && first.routers["10.0.0.2"].site === "", first);
    check("custom name: the one typed for the login page, until one is typed for vouchers", first.own === "Annex WiFi" && (await info({ voucherOwnName: " My  WiFi " })).own === "My WiFi", first);
    set("captivePortalConfigs", { "10.0.0.2": { businessNameOverride: "Annex WiFi", portalNameFrom: "router" } });
    const moved = await info({});
    check("another name picked on the login page: the old custom one is not printed", moved.own === "" && moved.routers["10.0.0.2"].name === "Shop WiFi", moved);
    set("captivePortalConfigs", { "10.0.0.2": { businessNameOverride: "Annex WiFi" } });
    check("no login page saved: not known", first.routers["10.0.0.1"].pin === null && first.routers["10.0.0.2"].pin === null, first);
    set("captivePortalConfigs", { s1: { authMethod: "PIN Only" }, "10.0.0.2": { authMethod: "Username & Password" } });
    const asks = (await info({})).routers;
    check("what each login page asks for", asks["10.0.0.1"].pin === true && asks["10.0.0.2"].pin === false, asks);
    check("no name stays no name", (await info({ showNameOnVouchers: false })).use === "none");
    for (const use of ["site", "business", "own", "none", "router"]) check(`chosen: ${use}`, (await info({ voucherName: use })).use === use);
    check("anything else counts as the router's", (await info({ voucherName: "x" })).use === "router");

    set("packages", [{ id: "p1", name: "Day", price: "5", durationValue: 1, durationUnit: "Days", routerIps: ["10.0.0.1"], status: "Active" }]);
    const v = (code: string, password: string | null) => ({ code, password, packageName: "Day", status: "Available", generatedAtMs: Date.now(), limitBy: "both", countFrom: "signin", devices: 1 });
    set("vouchers", [v("ab23", "123456"), v("abc234", "654321"), v("abcd34", null)]);
    const tryIt = async (username: string, password: string) => (await login.POST(new Request("http://x.test/api/portal/voucher", { method: "POST", headers: { "content-type": "application/json", "x-hsp-rt": token }, body: JSON.stringify({ username, password, mac: "AA:BB:CC:00:00:01" }) }))).status;
    check("4 characters: the code is not its own password", (await tryIt("ab23", "ab23")) === 401);
    check("4 characters with the password: in", (await tryIt("ab23", "123456")) === 200);
    // The QR code on a voucher: the short name of the business in it, and what the phone is told.
    const scan = await import("../src/routes/api/public/scan/route");
    const sources = await import("../src/server/siteUsage");
    const link = (await info({})).scan as string, id = link.split("/v/")[1];
    check("the QR code's address, with nothing private", /^https?:\/\/[^#]+\/v\/[A-Za-z0-9]{7}$/.test(link) && !link.includes(token) && !link.includes(t.id), link);
    const ask = async (code: string, from: string, of = id) => { const r = await scan.POST(new Request("http://x.test/api/public/scan", { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": from }, body: JSON.stringify({ id: of, code }) })); return { status: r.status, body: await r.json() }; };
    const away = await ask("ABC234", "41.0.0.9");
    check("scanned somewhere else: which Wi-Fi to join", away.status === 200 && away.body.here === false && away.body.wifi === "Hall" && away.body.login === "http://10.10.0.1/login", away);
    sources.noteRouterSource(token, "41.0.0.7");
    const here = await ask("abc234", "41.0.0.7");
    check("scanned on the Wi-Fi: straight on", here.body.here === true && !JSON.stringify(here.body).includes(token), here);
    check("unknown voucher or business: nothing is told", (await ask("nope99", "41.0.0.7")).status === 404 && (await ask("abc234", "41.0.0.7", "zzzzzzz")).status === 404);
    check("6 characters: works as before", (await tryIt("abc234", "abc234")) === 200 && (await tryIt("abcd34", "")) === 200);
  });
  console.log(failed ? `${failed} failed` : "all passed");
  process.exit(failed ? 1 : 0);
}
void main();
