// Texts to business owners: what is sent, who pays, the switches and the limits. A fake SMS company: no real text.
// Run: npx tsx scripts/owner-texts-test.ts
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
process.env.HOTSPOTPRO_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hotspotpro-ownertexts-"));
process.env.HOTSPOTPRO_RADIUS = "off";
process.env.ARKESEL_API_URL = "http://arkesel.test";
let passed = 0, failed = 0;
const check = (name: string, ok: boolean, detail: unknown = "") => { if (ok) passed += 1; else failed += 1; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  ${JSON.stringify(detail)?.slice(0, 500)}`}`); };
let texts: { to: string; text: string; key: string }[] = [];
globalThis.fetch = (async (u: RequestInfo | URL, init?: RequestInit) => {
  if (new URL(String(u)).host !== "arkesel.test") throw new Error(`unexpected call to ${u}`);
  const b = JSON.parse(String(init!.body));
  texts.push({ to: b.recipients[0], text: b.message, key: (init!.headers as Record<string, string>)["api-key"] });
  return new Response(JSON.stringify({ status: "success", data: [{ recipient: b.recipients[0], id: "1" }] }), { status: 200 });
}) as typeof fetch;
const settle = async () => { await new Promise((r) => setTimeout(r, 40)); const t = texts; texts = []; return t; };
const D = 86_400_000;

(async () => {
  const st = await import("../src/server/store");
  const auth = await import("../src/server/auth");
  const O = await import("../src/server/ownerTexts");
  const C = await import("../src/server/smsCredit");
  const { checkRouterAlerts } = await import("../src/server/alerts");
  const { checkStock } = await import("../src/server/bellAlerts");
  const stateRoute = await import("../src/routes/api/state/[key]/route");
  const mine = await import("../src/routes/api/owner-texts/route");
  const conn = await import("../src/routes/api/super/connections/route");
  const pass = await import("../src/routes/api/auth/password/route");

  const me = st.createTenant({ name: "Platform", ownerAccountId: "boss" });
  const tenant = (name: string, id: string, phone: string) => {
    const t = st.createTenant({ name, ownerAccountId: id });
    st.saveAccount({ id, tenantId: t.id, role: "admin", name, email: `${id}@x.test`, phone, passwordHash: auth.hashPassword("a-password-1"), createdAt: new Date().toISOString() } as never);
    return t;
  };
  st.saveAccount({ id: "boss", tenantId: me.id, role: "superadmin", name: "Boss", email: "boss@x.test", phone: "0200000000", passwordHash: "x", createdAt: new Date().toISOString() } as never);
  const ama = tenant("Ama Net", "ama", "0244000001"), kofi = tenant("Kofi Net", "kofi", "0244000002");
  const account = (key: string) => ({ enabled: true, gateway: "arkesel", creds: { arkesel: { apiKey: key } } });
  const cookie = (t: { id: string }, sub: string, x = {}) => `${auth.SESSION_COOKIE}=${auth.createSessionToken({ email: `${sub}@x.test`, tid: t.id, sub, role: "admin", ...x } as never)}`;
  const req = (c: string, method: string, body?: unknown) => new Request("http://x.test/", { method, headers: { "content-type": "application/json", cookie: c }, body: body ? JSON.stringify(body) : undefined });
  const inA = <T,>(fn: () => T) => st.withTenant(ama.id, fn);
  const savePackages = async (names: string[]) => { const r = await inA(() => stateRoute.PUT(req(cookie(ama, "ama"), "PUT", { value: names.map((name) => ({ id: name, name, price: 5 })) }), { params: Promise.resolve({ key: "packages" }) })); return r.status; };

  // ---- before the platform has an SMS account ----
  inA(() => st.setState("packages", [{ id: "Day", name: "Day" }], "t"));
  await savePackages(["Day", "Week"]);
  check("no SMS account anywhere: nothing is sent, saving still works", (await settle()).length === 0);
  st.withTenant(me.id, () => st.setState("smsSettings", account("PLATFORM"), "t"));

  // ---- packages ----
  check("saved", (await savePackages(["Day", "Week", "Month"])) === 200);
  let t = await settle();
  check("a new package: the platform texts the owner", t.length === 1 && t[0].key === "PLATFORM" && t[0].to === "233244000001" && /package "Month" was created/.test(t[0].text), t);
  await savePackages(["Day", "Week"]);
  check("changing or deleting one is not news", (await settle()).length === 0);
  await savePackages(["Day", "Week", "Win http://bad.com/x"]);
  t = await settle();
  check("a web address in a name does not become a link", t.length === 1 && !/bad\.com|:\/\//.test(t[0].text), t);

  // ---- routers ----
  const real = Date.now;
  const beat = () => (Date.now = real, inA(() => st.recordBeat("tok-ama-12345678")));
  const later = (min: number) => { const at = real() + min * 60_000; Date.now = () => at; };
  inA(() => st.setState("routers", [{ ip: "10.0.0.1", name: "Shop (hAP)", status: "Online", provisioningToken: "tok-ama-12345678" }], "t"));
  beat(); await checkRouterAlerts(); t = await settle();
  check("a new router is connected", t.length === 1 && /router Shop is connected/.test(t[0].text), t);
  later(7); await checkRouterAlerts(); t = await settle();
  const toOwner = (l: typeof t) => l.filter((x) => x.to === "233244000001");
  check("router off: the owner's own phone, with nobody chosen", toOwner(t).length === 1 && /Shop is OFFLINE/.test(toOwner(t)[0].text), t);
  later(8); await checkRouterAlerts();
  check("once only", toOwner(await settle()).length === 0);
  beat(); await checkRouterAlerts(); t = await settle();
  check("and when it is back", toOwner(t).length === 1 && /back ONLINE/.test(toOwner(t)[0].text), t);
  inA(() => st.setState("notificationSettings", { mikrotikStatusEnabled: true, mikrotikNotificationPhones: "0244000011, 0244000012" }, "t"));
  later(20); await checkRouterAlerts(); t = await settle();
  check("phones that were chosen: the platform pays for the first", t.filter((x) => /Shop is/.test(x.text)).map((x) => x.to).join() === "233244000011", t);
  inA(() => st.setState("notificationSettings", { mikrotikStatusEnabled: false, mikrotikNotificationPhones: "" }, "t"));
  beat(); await checkRouterAlerts();
  check("switched off by the business: nothing", !(await settle()).some((x) => /Shop is/.test(x.text)));
  Date.now = real;

  // ---- stock ----
  const stock = (n: number) => inA(() => { st.setState("vouchers", Array.from({ length: 30 }, (_, i) => ({ code: `V${i}`, packageName: "Day", status: i < n ? "Available" : "Used" })), "t"); checkStock(); });
  stock(30); stock(19); t = await settle();
  check("vouchers running low", t.length === 1 && /Day vouchers are running low: 19 left/.test(t[0].text), t);
  stock(18); check("only when it crosses the number", (await settle()).length === 0);
  stock(0); check("and finished", /finished/.test((await settle())[0]?.text ?? ""));

  // ---- switches ----
  const post = async (c: string, body: unknown) => { const r = await inA(() => mine.POST(req(c, "POST", body))); return { status: r.status, body: await r.json() }; };
  const off = await post(cookie(ama, "ama"), { key: "packages", on: false });
  check("the owner switches one off", off.status === 200 && off.body.texts.find((x: { key: string }) => x.key === "packages").on === false && off.body.phone === "0244000001", off.body);
  await savePackages(["Day", "A"]); check("...and it stops", (await settle()).length === 0);
  await post(cookie(ama, "ama"), { key: "packages", on: true });
  check("an agent or stranger cannot", (await post(cookie(ama, "ag", { role: "agent" }), { key: "packages", on: false })).status === 403 && (await post("", { key: "packages", on: false })).status === 403 && (await post(cookie(ama, "ama"), { key: "zzz", on: false })).status === 400);
  check("nor write it as saved data", (await inA(() => stateRoute.PUT(req(cookie(ama, "ama"), "PUT", { value: { off: [] } }), { params: Promise.resolve({ key: "ownerTexts" }) }))).status === 403);
  const boss = cookie(me, "boss", { sup: true });
  const view = await (await conn.GET(req(boss, "GET"))).json();
  check("all are on at the super admin from the start", view.ownerTexts.texts.length === O.OWNER_TEXTS.length && view.ownerTexts.texts.every((x: { on: boolean }) => x.on));
  await conn.POST(req(boss, "POST", { action: "owner-text", key: "packages", on: false }));
  await savePackages(["Day", "A", "B"]);
  check("off at the super admin: the platform does not pay", (await settle()).length === 0);
  C.addSmsCredit(ama.id, 5);
  await savePackages(["Day", "A", "B", "C"]);
  check("...SMS the business bought are used", (await settle()).length === 1 && C.smsLeft(ama.id) === 4);
  inA(() => st.setState("smsSettings", account("OWN"), "t"));
  await savePackages(["Day", "A", "B", "C", "E"]);
  check("...its own SMS company goes first", (await settle())[0]?.key === "OWN" && C.smsLeft(ama.id) === 4);
  await conn.POST(req(boss, "POST", { action: "owner-text", key: "packages", on: true }));

  // ---- limit, suspended, set-up ----
  let n = 0;
  for (let i = 0; i < 14; i++) if (await st.withTenant(kofi.id, () => O.textOwner("feedback", "x"))) n += 1;
  check("the platform pays for at most 10 of a kind a day", n === O.PLATFORM_DAILY && (await settle()).length === 10, n);
  check("another kind still goes", await st.withTenant(kofi.id, () => O.textOwner("agentApplied", "x")));
  st.updateTenant(kofi.id, { handover: "setup" });
  check("not to a client whose business is still being built", !(await st.withTenant(kofi.id, () => O.textOwner("stock", "x"))));
  st.updateTenant(kofi.id, { handover: "done" }); await settle();

  // ---- password ----
  const change = await pass.POST(req(cookie(kofi, "kofi"), "POST", { currentPassword: "a-password-1", newPassword: "a-password-2" }));
  t = await settle();
  check("password changed", change.status === 200 && t.length === 1 && t[0].to === "233244000002" && /password was changed/.test(t[0].text) && !t[0].text.includes("a-password"), t);

  // ---- subscription ----
  const sub = async (days: number) => { const now = real(); st.updateTenant(kofi.id, { billPlan: "percent", accessUntilMs: undefined, createdAt: new Date(now - (90 - days) * D).toISOString() }); return now; };
  const look = (at: number) => st.withTenant(kofi.id, () => O.checkSubscriptionTexts(at));
  look(real()); check("while nobody is charged, nothing", (await settle()).length === 0);
  st.setPlatformSettings({ charging: { on: true, since: 0 }, site: { pricing: { freeMonths: 3 } } } as never);
  let now = await sub(10); look(now); check("ten days left: nothing", (await settle()).length === 0);
  now += 8 * D; look(now); t = await settle();
  check("two days left: a reminder with the day", t.length === 1 && /free period ends on \d+ \w+ 20\d\d/.test(t[0].text), t);
  look(now + 2 * 3_600_000); check("only once", (await settle()).length === 0);

  console.log(`\n${passed} passed, ${failed} failed`);
  fs.rmSync(process.env.HOTSPOTPRO_DATA_DIR!, { recursive: true, force: true });
  process.exit(failed ? 1 : 0);
})();
