// Texts to online buyers in the business's own words and name, the super admin's approval, the welcome texts with the
// installers' group, access points that go off, and who may see a buyer's email. A fake SMS company: no real text.
// Run: npx tsx scripts/buyer-sms-test.ts
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
process.env.HOTSPOTPRO_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hotspotpro-buyersms-"));
process.env.HOTSPOTPRO_RADIUS = "off";
process.env.ARKESEL_API_URL = "http://arkesel.test";
let passed = 0, failed = 0;
const check = (name: string, ok: boolean, detail: unknown = "") => { if (ok) passed += 1; else failed += 1; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  ${JSON.stringify(detail)?.slice(0, 400)}`}`); };
let texts: { to: string; text: string; sender: string; key: string; ok: boolean }[] = [];
let refuse = "";
globalThis.fetch = (async (u: RequestInfo | URL, init?: RequestInit) => {
  if (new URL(String(u)).host !== "arkesel.test") throw new Error(`unexpected call to ${u}`);
  const b = JSON.parse(String(init!.body)), ok = b.sender !== refuse;
  texts.push({ to: b.recipients[0], text: b.message, sender: b.sender, key: (init!.headers as Record<string, string>)["api-key"], ok });
  return new Response(JSON.stringify(ok ? { status: "success", data: [{ recipient: b.recipients[0], id: "1" }] } : { status: "error", message: "Invalid sender" }), { status: ok ? 200 : 422 });
}) as typeof fetch;
const settle = async () => { await new Promise((r) => setTimeout(r, 60)); const t = texts; texts = []; return t; };

(async () => {
  const st = await import("../src/server/store");
  const auth = await import("../src/server/auth");
  const B = await import("../src/server/buyerSms");
  const P = await import("../src/server/purchase");
  const F = await import("../src/server/features");
  const G = await import("../src/server/groupInvites");
  const O = await import("../src/server/ownerTexts");
  const { requestItems } = await import("../src/server/superRequests");
  const { platformContacts } = await import("../src/server/superContacts");
  const mine = await import("../src/routes/api/business/buyer-sms/route");
  const decide = await import("../src/routes/api/super/sender-names/route");
  const pays = await import("../src/routes/api/payments/route");
  const profile = await import("../src/routes/api/business/profile/route");
  const apply = await import("../src/routes/api/installers/apply/route");
  const conn = await import("../src/routes/api/super/connections/route");

  const me = st.createTenant({ name: "Platform", ownerAccountId: "boss" });
  st.saveAccount({ id: "boss", tenantId: me.id, role: "superadmin", name: "Boss", email: "boss@x.test", phone: "0200000000", passwordHash: "x", createdAt: new Date().toISOString() } as never);
  const tenant = (name: string, id: string, phone?: string) => {
    const t = st.createTenant({ name, ownerAccountId: id });
    st.saveAccount({ id, tenantId: t.id, role: "admin", name, email: `${id}@x.test`, phone, passwordHash: "x", createdAt: new Date().toISOString() } as never);
    return t;
  };
  const ama = tenant("Ama Net", "ama", "0244000001"), esi = tenant("Esi Net", "esi");
  const cookie = (t: { id: string }, sub: string, x = {}) => `${auth.SESSION_COOKIE}=${auth.createSessionToken({ email: `${sub}@x.test`, tid: t.id, sub, role: "admin", ...x } as never)}`;
  const req = (c: string, method: string, body?: unknown) => new Request("http://x.test/", { method, headers: { "content-type": "application/json", cookie: c }, body: body ? JSON.stringify(body) : undefined });
  const inA = <T,>(fn: () => T) => st.withTenant(ama.id, fn);
  const account = (key: string) => ({ enabled: true, gateway: "arkesel", senderId: key === "PLATFORM" ? "HotspotPro" : "AmaOwn", creds: { arkesel: { apiKey: key } } });
  st.withTenant(me.id, () => st.setState("smsSettings", account("PLATFORM"), "t"));
  inA(() => { st.setState("packages", [{ id: "d", name: "1 Day", price: 5, durationValue: 1, durationUnit: "Days" }], "t"); st.setState("branding", { businessName: "Ama Net" }, "t"); });
  const sup = cookie(me, "boss", { sup: true }), owner = cookie(ama, "ama");
  const save = async (message: string, name: string) => { const r = await inA(() => mine.PUT(req(owner, "PUT", { message, name }))); return { status: r.status, body: await r.json() }; };
  const answer = async (action: string, name: string, c = sup) => (await decide.POST(req(c, "POST", { tenantId: ama.id, name, action }))).status;
  let n = 0;
  const buy = async (x: Record<string, unknown> = {}) => {
    const id = `HP${++n}`;
    inA(() => { st.savePayment({ id, gateway: "paystack", status: "pending", amount: 5, currency: "GHS", phone: "0249999999", network: "mtn", packageId: "d", packageName: "1 Day", routerIp: null, buyerType: "self", recipientPhone: null, deviceMac: null, createdAt: new Date().toISOString(), log: [], ...x } as never); P.markPaid(id); });
    return { texts: await settle(), code: inA(() => st.getPayment(id))!.voucherCode! };
  };

  // ---- asking and approving ----
  let b = await buy();
  check("before anything: the usual text from the platform's name", b.texts.length === 1 && b.texts[0].sender === "HotspotPro" && b.texts[0].text.startsWith("Ama Net: Your 1 Day internet voucher"), b.texts);
  check("bad names and messages are refused", (await save("Code {code}", "AB")).status === 400 && (await save("Code {code}", "Way too long name")).status === 400 && (await save("Code {code}", "A.B-C")).status === 400 && (await save("Code {code}", "12345")).status === 400
    && (await save("No code here", "AMAWIFI")).status === 400 && (await save("{code} at bad.com now", "AMAWIFI")).status === 400);
  const s1 = await save("Thanks! {package} at {business}: {code}", "AMA WIFI");
  check("a name is asked for and waits", s1.status === 200 && s1.body.status === "pending" && s1.body.live === null, s1);
  const r1 = requestItems().find((r) => r.kind === "sender");
  check("the super admin sees it under Requests", r1?.waiting === true && r1.id === "AMA WIFI" && r1.from === "Ama Net" && r1.detail.includes("Thanks!"), r1);
  b = await buy();
  check("nothing changes for buyers until it is approved", b.texts.length === 1 && b.texts[0].sender === "HotspotPro" && b.texts[0].text.includes("internet voucher"), b.texts);
  check("a business cannot approve its own name", (await answer("approve", "AMA WIFI", owner)) === 403);
  check("a name that changed meanwhile is not approved by mistake", (await answer("approve", "OTHER")) === 409);
  check("approved", (await answer("approve", "AMA WIFI")) === 200);
  let t = await settle();
  check("the owner is told", t.length === 1 && t[0].to === "233244000001" && /AMA WIFI is ready/.test(t[0].text), t);
  b = await buy();
  check("buyers get the business's words from its name, with the code", b.texts.length === 1 && b.texts[0].sender === "AMA WIFI" && b.texts[0].text === `Thanks! 1 Day at Ama Net: ${b.code}` && b.texts[0].key === "PLATFORM", b.texts);
  b = await buy({ buyerType: "device", deviceMac: "AA:BB:CC:00:11:22" });
  check("a TV keeps the words that say what to do, from the business's name", b.texts.length === 1 && b.texts[0].sender === "AMA WIFI" && b.texts[0].text.includes("ready for device"), b.texts);
  check("other texts stay with the platform's name", (await (async () => { inA(() => O.tellOwner("password", "HotspotPro: x")); return settle(); })())[0]?.sender === "HotspotPro");

  // ---- a refused sender name never costs the buyer the code ----
  refuse = "AMA WIFI";
  b = await buy();
  check("the SMS company refuses the name: the usual text goes out at once", b.texts.length === 2 && !b.texts[0].ok && b.texts[1].ok && b.texts[1].sender === "HotspotPro" && b.texts[1].text.includes(b.code), b.texts);
  refuse = "";

  // ---- changing it ----
  check("new words need no approval", (await save("Hello, code {code}", "AMA WIFI")).body.status === "approved");
  check("…and are used", (await buy()).texts[0].text.startsWith("Hello, code "));
  const s2 = await save("Hello, code {code}", "AMA ZONE");
  check("a new name waits while the old one keeps working", s2.body.status === "pending" && s2.body.live === "AMA WIFI" && (await buy()).texts[0].sender === "AMA WIFI");
  await answer("reject", "AMA ZONE"); t = await settle();
  check("rejected: the owner is told, the old name keeps working", /not accepted/.test(t[0]?.text ?? "") && (await buy()).texts[0].sender === "AMA WIFI", t);
  check("back to the old name: no new request", (await save("Hello, code {code}", "AMA WIFI")).body.status === "approved");
  F.setFeatureReleased("buyer-sms", false, "t");
  check("switched off under New features: closed, and buyers get the usual text", (await save("Hello {code}", "AMA WIFI")).status === 403 && (await buy()).texts[0].sender === "HotspotPro");
  F.setFeatureReleased("buyer-sms", true, "t");
  check("stopped by the super admin", (await answer("stop", "AMA WIFI")) === 200 && (await settle()).length === 0 && (await buy()).texts[0].sender === "HotspotPro");
  inA(() => st.setState("smsSettings", account("AMA"), "t"));
  check("its own SMS company: its own words and Sender ID, without asking", (await save("Own words {code}", "")).status === 200);
  b = await buy();
  check("…and no text from the platform", b.texts.length === 1 && b.texts[0].key === "AMA" && b.texts[0].sender === "AmaOwn" && b.texts[0].text === `Own words ${b.code}`, b.texts);
  inA(() => st.setState("smsSettings", { enabled: false }, "t"));

  // ---- buyers' phones and emails ----
  await buy({ phone: "0248888888", email: "kojo@mail.test", marketingOptIn: true });
  const people = platformContacts().clients;
  check("the super admin has every buyer, with the email they typed", people.find((c) => c.phone === "0248888888")?.email === "kojo@mail.test" && people.some((c) => c.phone === "0249999999" && !c.optIn), people);
  const seen = await (await inA(() => pays.GET(req(owner, "GET")))).text();
  check("the business sees neither the phone nor the email", !seen.includes("0248888888") && !seen.includes("kojo@mail.test") && seen.includes("1 Day"));
  st.setPlatformSettings({ installersGroupLink: "https://chat.whatsapp.com/InStAlLeRs1234" });
  check("a buyer never gets a group link", !(await buy({ marketingOptIn: true })).texts.some((x) => x.text.includes("chat.whatsapp.com")));

  // ---- welcome, with the installers' group ----
  await G.welcomeAccount("owner", { phone: "0243000001", email: "", name: "Kofi Mensah", business: "Kofi Net" }); t = await settle();
  check("a new business: created, add a router, thank you, and the installers' group", t.length === 1 && /Congratulations Kofi! .*account is created.*add a router.*Thank you.*installers' WhatsApp group: https:\/\/chat\.whatsapp\.com\/InStAlLeRs1234/.test(t[0].text), t);
  await G.welcomeAccount("owner", { phone: "0243000001", email: "", name: "Kofi", business: "" });
  check("once only", (await settle()).length === 0);
  await G.welcomeAccount("owner", { phone: "0243000002", email: "", name: "", business: "" }); t = await settle();
  check("no name yet: the words still read well", t[0]?.text.startsWith("Congratulations! Your HotspotPro"), t);
  const put = await st.withTenant(esi.id, () => profile.PUT(req(cookie(esi, "esi"), "PUT", { businessName: "Esi Net", country: "Ghana", location: "Tema", name: "Esi Owusu", phone: "0243000003" }))); t = await settle();
  check("signed up by email: the text goes when the phone is added", put.status === 200 && t.length === 1 && t[0].to === "233243000003" && t[0].text.startsWith("Congratulations Esi!"), t);
  const site = await import("../src/server/siteSettings");
  if (site.siteView().nav.installers) {
    const a = await st.withTenant(esi.id, () => apply.POST(req(cookie(esi, "esi"), "POST", { name: "Esi Owusu", phone: "0243000003", region: "Ghana", brands: ["MikroTik"] }))); t = await settle();
    check("applying as an installer: thanked, with the group link again", a.status === 200 && t.length === 1 && /application/.test(t[0].text) && t[0].text.includes("InStAlLeRs1234"), [a.status, t]);
  } else check("installers page is on", false);

  // ---- installer access: asked for, answered, and told ----
  const access = await import("../src/server/installerAccess");
  const apps = await import("../src/routes/api/super/installer-apps/route");
  const clients = await import("../src/routes/api/installer/clients/route");
  const build = () => st.withTenant(esi.id, () => clients.GET(req(cookie(esi, "esi"), "GET")));
  const decideApp = (action: string) => apps.POST(req(sup, "POST", { action, id: (st.platformSettings().installerApps ?? [])[0]!.id }));
  check("waiting: no clients can be built yet", !access.mayInstall("esi") && (await build()).status === 403);
  await decideApp("reject"); t = await settle();
  check("not this time: the owner is texted", t.length === 1 && t[0].to === "233243000003" && /not approved/.test(t[0].text) && (await build()).status === 403, t);
  await decideApp("approve"); t = await settle();
  check("approved: the owner is texted once and can build", t.length === 1 && /request is approved/.test(t[0].text) && (await build()).status === 200, t);
  site.showPart("installers", false);
  const shut = await st.withTenant(ama.id, () => apply.POST(req(cookie(ama, "ama"), "POST", { name: "Ama Net", phone: "0244000001", region: "Ghana", brands: ["MikroTik"] }))); await settle();
  check("asking works while the public installers page is off", shut.status === 200, shut.status);

  // ---- the super admin's own words, and access points ----
  const act = async (body: unknown) => { const r = await conn.POST(req(sup, "POST", body)); return { status: r.status, body: await r.json() }; };
  check("words without {name} are refused", (await act({ action: "messages", texts: { router: "Router {name} is down", ap: "It is off" } })).status === 400 && O.words("router", { name: "A" }).includes("OFFLINE"));
  check("something that cannot be filled in is refused", (await act({ action: "messages", texts: { ap: "{name} {price}" } })).status === 400 && (await act({ action: "messages", texts: { nope: "hello there" } })).status === 400 && (await act({ action: "messages", texts: {} })).status === 400);
  const w = await act({ action: "messages", texts: { ap: "AP {name} at {router} is down", "welcome:learner": "Hello {name}, welcome to school" } });
  check("several are saved at once", w.body.welcome?.learner.text === "Hello {name}, welcome to school" && w.body.welcome.learner.sms === true, w.body.welcome);
  await act({ action: "messages", texts: { "welcome:learner": "" } });
  check("every automatic text is listed, with words to fill in", w.body.ownerTexts.words.length === Object.keys(O.WORDS).length && w.body.ownerTexts.words.every((x: { of: string; text: string }) => x.text && (x.of === "buyer" || w.body.ownerTexts.texts.some((y: { key: string }) => y.key === x.of))));
  check("every first wording passes its own check", (Object.keys(O.WORDS) as (keyof typeof O.WORDS)[]).every((k) => !O.wordsProblem(k, O.WORDS[k].text) && !/[{}]/.test(O.sampleWords(k))));
  check("own words are saved and used", w.body.ownerTexts?.words.find((x: { key: string }) => x.key === "ap").text === "AP {name} at {router} is down" && O.words("ap", { name: "Gate", router: "Shop" }) === "AP Gate at Shop is down", w);
  await act({ action: "messages", texts: { ap: "" } });
  check("empty goes back to the first wording", O.words("ap", { name: "Gate", router: "Shop (ether2)" }) === "HotspotPro: access point Gate on Shop (ether2) is OFF. Check its power and cable.");

  const { checkRouterAlerts } = await import("../src/server/alerts");
  const nm = await import("../src/server/networkMap");
  // The whole clock moves, also for "new Date()", which is what a check-in is written down with.
  const RealDate = Date, t0 = Date.now();
  const moveTo = (at: number) => { globalThis.Date = class extends RealDate { constructor(...a: unknown[]) { super(...((a.length ? a : [at]) as [number])); } static now() { return at; } } as DateConstructor; };
  const MAC = "AA:BB:CC:DD:EE:01", TOKEN = "tok-aps-12345678";
  const row = (on: boolean, at: number) => ({ ip: "10.0.0.9", name: "Shop (hAP)", status: "Online", provisioningToken: TOKEN, neighbors: [{ mac: MAC, address: "10.5.50.2", identity: "Gate AP", board: "cAP", platform: "MikroTik", iface: "ether2", online: on, firstSeenAt: new Date(t0).toISOString(), lastSeenAt: new Date(on ? at : t0).toISOString() }] });
  const minute = async (on: boolean, min: number) => {
    const at = t0 + min * 60_000; moveTo(at);
    inA(() => {
      st.setState("routers", [row(on, at)], "t"); st.recordBeat(TOKEN);
      nm.recordLive(TOKEN, ["s|CC:CC:CC:00:00:01", "p|ether1|1|", "p|ether2|1|", ...(on ? [`h|${MAC}|ether2`] : [])].join("\n"));
    });
    await checkRouterAlerts();
    return (await settle()).filter((x) => /Gate AP/.test(x.text) && x.to === "233244000001");
  };
  try {
    await minute(true, 0); await minute(true, 1);
    const all = [] as typeof texts;
    for (let m = 2; m < 16; m += 1) all.push(...(await minute(false, m)));
    check("an access point goes off: the owner is texted once, with its name", all.length === 1 && /access point Gate AP on Shop.* is OFF/.test(all[0].text), all);
    const back = [...(await minute(true, 16)), ...(await minute(true, 17))];
    check("and when it is back", back.length === 1 && /Gate AP on Shop.*back ON/.test(back[0].text), back);
    inA(() => O.setOwnerText("aps", false, "t"));
    const off = [] as typeof texts;
    for (let m = 18; m < 32; m += 1) off.push(...(await minute(false, m)));
    check("the owner can switch these off", off.length === 0, off);
  } finally { globalThis.Date = RealDate; }
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
