// Deleting a site: only the group goes, its routers keep what the site gave them. And the AI support switch.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
process.env.HOTSPOTPRO_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hsp-sitedel-"));
delete process.env.ANTHROPIC_API_KEY;
let passed = 0, failed = 0;
const check = (name: string, ok: boolean, detail: unknown = "") => { if (ok) passed += 1; else failed += 1; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  ${String(JSON.stringify(detail)).slice(0, 500)}`}`); };
const calls: { url: string; key: string | null }[] = [];
let answer = 200;
globalThis.fetch = (async (u: string | URL | Request, init?: RequestInit) => {
  calls.push({ url: String(u instanceof Request ? u.url : u), key: (new Headers(init?.headers).get("authorization") ?? new Headers(init?.headers).get("x-api-key"))?.replace("Bearer ", "") ?? null });
  return new Response(JSON.stringify(answer === 200 ? { id: "m", type: "model", display_name: "x", created_at: "2026-01-01T00:00:00Z" } : { type: "error", error: { type: "authentication_error", message: "bad" } }), { status: answer, headers: { "content-type": "application/json" } });
}) as typeof fetch;

(async () => {
  const s = await import("../src/server/store");
  const auth = await import("../src/server/auth");
  const del = await import("../src/routes/api/sites/delete/route");
  const conn = await import("../src/routes/api/super/connections/route");
  const ai = await import("../src/server/aiSupport");
  const t = s.createTenant({ name: "Ama Wifi", ownerAccountId: "o" });
  const db = s.currentDatabase() as unknown as { accounts: Record<string, unknown>[] };
  db.accounts.push({ id: "o", email: "a@b.test", role: "admin", tenantId: t.id, passwordHash: "", createdAt: "" });
  const post = (route: { POST: (r: Request) => Promise<Response> }, body: unknown, who: Record<string, unknown>) => s.withTenant(t.id, async () => {
    const r = await route.POST(new Request("http://x.test/", { method: "POST", headers: { "content-type": "application/json", cookie: `${auth.SESSION_COOKIE}=${auth.createSessionToken({ email: "a@b.test", tid: t.id, ...who } as never)}` }, body: JSON.stringify(body) }));
    return { status: r.status, body: (await r.json()) as Record<string, never> };
  });
  const owner = { sub: "o", role: "admin" };
  await s.withTenant(t.id, async () => {
    const value = <T,>(k: string) => s.getState(k)?.value as T;
    s.setState("businessLocations", [{ id: "s1", name: "Shop", ssidMode: "siteWide", siteWideSsid: "Shop WiFi" }, { id: "s2", name: "Hostel" }], "t");
    s.setState("routers", [{ ip: "10.0.0.1", name: "R1", siteId: "s1", provisioningToken: "a" }, { ip: "10.0.0.2", name: "R2", siteId: "s1", wifiSsid: "Own" }, { ip: "10.0.0.3", name: "R3", siteId: "s2" }], "t");
    s.setState("captivePortalConfigs", { s1: { title: "Shop page" }, s2: { title: "Hostel page" }, "10.0.0.2": { title: "old" } }, "t");
    s.setState("paymentAccounts", { sites: { s1: "acc" }, routers: { "10.0.0.2": "mine" } }, "t");
    s.setState("senderNames", { sites: { s1: "SHOP" }, routers: {} }, "t");
    s.setState("systemUsers", [{ id: "u1", role: "manager", siteIds: ["s1", "s2"], routerIps: [] }, { id: "u2", siteIds: ["s1"], routerIps: [] }], "t");
    s.setState("packages", [{ name: "Day", applySiteId: "s1", routerIps: ["10.0.0.1"] }], "t");
    s.setState("vouchers", [{ code: "V1", status: "Used", routerIp: "10.0.0.1", generatedAtMs: 1 }], "t");
    const before = JSON.stringify(value("vouchers"));
    check("an agent, or someone who may only look, cannot", (await post(del, { id: "s1" }, { sub: "ama", role: "agent" })).status === 401 && (await post(del, { id: "s1" }, { ...owner, ro: true })).status === 403 && value<unknown[]>("businessLocations").length === 2);
    const r = await post(del, { id: "s1" }, owner);
    check("the owner can; it says how many routers stayed", r.status === 200 && r.body.routers === (2 as never), r);
    const routers = value<Record<string, unknown>[]>("routers");
    check("only that site is gone, every router stays", value<{ id: string }[]>("businessLocations").map((x) => x.id).join() === "s2" && routers.length === 3 && !routers[0].siteId && !routers[1].siteId && routers[2].siteId === "s2", routers);
    check("the routers keep the site's Wi-Fi name, login page, payment account and sender name", routers[0].wifiSsid === "Shop WiFi" && routers[1].wifiSsid === "Own"
      && JSON.stringify(value("captivePortalConfigs")) === JSON.stringify({ s2: { title: "Hostel page" }, "10.0.0.2": { title: "Shop page" }, "10.0.0.1": { title: "Shop page" } })
      && JSON.stringify(value("paymentAccounts")) === JSON.stringify({ sites: {}, routers: { "10.0.0.2": "mine", "10.0.0.1": "acc" } })
      && (value<{ routers: Record<string, string> }>("senderNames").routers["10.0.0.1"]) === "SHOP", [value("captivePortalConfigs"), value("paymentAccounts")]);
    const staff = value<{ siteIds: string[]; routerIps: string[] }[]>("systemUsers");
    check("system users keep those routers and get no others", staff[0].siteIds.join() === "s2" && staff.every((u) => u.routerIps.join() === "10.0.0.1,10.0.0.2") && staff[1].siteIds.length === 0, staff);
    check("vouchers are untouched, the package stays on its router", JSON.stringify(value("vouchers")) === before && value<{ applySiteId: null; routerIps: string[] }[]>("packages")[0].routerIps.join() === "10.0.0.1");
    check("a second time: already deleted", (await post(del, { id: "s1" }, owner)).status === 404);
  });

  // ---- AI support ----
  check("off without a key", !ai.aiSupportConfigured());
  check("an owner cannot touch the key", (await post(conn, { action: "ai", apiKey: "sk-ant-" + "x".repeat(40) }, owner)).status >= 401);
  const sup = { sub: "boss", role: "admin", sup: true };
  db.accounts.push({ id: "boss", email: "a@b.test", role: "superadmin", tenantId: t.id, passwordHash: "", createdAt: "" });
  check("something that is no key is refused before it is sent anywhere", (await post(conn, { action: "ai", apiKey: "hello" }, sup)).status === 400 && calls.length === 0);
  answer = 401;
  const wrong = await post(conn, { action: "ai", apiKey: "sk-ant-" + "w".repeat(40) }, sup);
  check("a key Claude does not accept is not saved", wrong.status === 400 && /not accept/.test(String(wrong.body.message)) && !ai.aiSupportConfigured(), wrong);
  answer = 200;
  const key = "sk-ant-" + "g".repeat(36) + "WXYZ";
  const ok = await post(conn, { action: "ai", apiKey: key }, sup);
  check("a good key: on, and only its last letters are shown", ok.status === 200 && ai.aiSupportConfigured() && calls.at(-1)?.key === key && JSON.stringify(ok.body).includes("WXYZ") && !JSON.stringify(ok.body).includes(key), ok);
  check("it is kept encrypted", !JSON.stringify(s.platformSettings()).includes(key));
  await post(conn, { action: "ai-switch", on: false }, sup);
  check("switched off, the key stays", !ai.aiSupportConfigured() && !!s.platformSettings().vault?.anthropic);
  await post(conn, { action: "ai-switch", on: true }, sup);
  check("and on again", ai.aiSupportConfigured());
  await post(conn, { action: "ai-remove" }, sup);
  check("disconnected", !ai.aiSupportConfigured());
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
