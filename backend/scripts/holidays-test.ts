// The holiday calendar and wishing customers by SMS. No text leaves this computer.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
process.env.HOTSPOTPRO_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hsp-holidays-"));
let passed = 0, failed = 0;
const check = (name: string, ok: boolean, detail: unknown = "") => { if (ok) passed += 1; else failed += 1; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  ${String(JSON.stringify(detail)).slice(0, 600)}`}`); };
const texts: { to: string; text: string }[] = [];
let gateway = 200;
globalThis.fetch = (async (u: string | URL | Request) => { const url = new URL(String(u)); texts.push({ to: url.searchParams.get("to") ?? "", text: url.searchParams.get("content") ?? "" }); return new Response(`to ${url.searchParams.get("to")}`, { status: gateway }); }) as typeof fetch;
const at = (iso: string) => Date.parse(iso);
(async () => {
  const s = await import("../src/server/store");
  const h = await import("../src/server/holidays");
  const g = await import("../src/server/greetings");
  const a = await import("../src/server/announcements");
  const auth = await import("../src/server/auth");
  const pricing = await import("../src/server/pricing");
  const access = await import("../src/server/access");
  const route = await import("../src/routes/api/greetings/route");
  const day = (id: string, y: number) => h.holidaysIn(y).find((x) => x.id === id)?.date;
  const names = (country: string | undefined, iso: string, timezone = "UTC") => h.holidaysNow({ country, timezone }, at(iso)).map((x) => x.id);

  check("Easter", day("easter", 2027) === "2027-03-28" && day("easter", 2028) === "2028-04-16" && day("good-friday", 2027) === "2027-03-26");
  check("Orthodox Easter", day("orthodox-easter", 2026) === "2026-04-12" && day("orthodox-easter", 2027) === "2027-05-02");
  check("Eid", day("eid-fitr", 2026) === "2026-03-20" && day("eid-adha", 2026) === "2026-05-27", [day("eid-fitr", 2026), day("eid-adha", 2026)]);
  check("nth weekdays", day("mothers-day", 2027) === "2027-05-09" && day("fathers-day", 2027) === "2027-06-20" && day("thanksgiving-us", 2027) === "2027-11-25" && day("farmers-day", 2027) === "2027-12-03");
  const ids = h.holidaysIn(2027).map((x) => x.id);
  check("every day has its own id, words and a real date", new Set(ids).size === ids.length && h.holidaysIn(2027).every((x) => x.title && x.sms.includes("{business}") && x.sms.length <= 160 && /^2027-\d\d-\d\d$/.test(x.date)), ids.filter((x, i) => ids.indexOf(x) !== i));
  const { REGIONS } = await import("../src/server/region");
  const real = new Set(REGIONS.map((r) => r.country));
  check("only countries that exist", h.holidaysIn(2027).every((x) => [...x.countries, ...x.except].every((c) => real.has(c))));
  check("Ghana's day in Ghana only", names("Ghana", "2027-03-06T12:00Z").join() === "ghana-independence-day" && names("Kenya", "2027-03-06T12:00Z").length === 0 && names(undefined, "2027-03-06T12:00Z").length === 0);
  check("Christmas: 24 to 26, not where it is not kept", names("Ghana", "2027-12-24T00:10Z").includes("christmas") && names("Ghana", "2027-12-26T23:00Z").includes("christmas") && !names("Ghana", "2027-12-27T00:10Z").length && !names("Saudi Arabia", "2027-12-25T12:00Z").length);
  check("the business's own clock", names("New Zealand", "2026-12-31T11:30Z", "Pacific/Auckland").includes("new-year") && !names("United States", "2027-01-01T04:00Z", "America/New_York").includes("new-year"));
  check("a visitor's country from the time zone", h.countryOfZone("Africa/Accra").country === "Ghana" && h.countryOfZone("America/Los_Angeles").country === "United States" && !h.countryOfZone("<x>").country && names(h.countryOfZone("Antarctica/Troll").country, "2027-12-25T12:00Z", "Antarctica/Troll").includes("christmas"));

  // ---- super admin ----
  const words = { title: "Akwaaba!", message: "", sms: "Hi from {business}", sticker: "🎉", effect: "" };
  h.changeHolidays({ action: "toggle", id: "christmas", on: false });
  check("one day off", !names("Ghana", "2027-12-25T12:00Z").length);
  h.changeHolidays({ action: "toggle", id: "christmas", on: true });
  check("words, and no snow, kept through a save to disk", h.changeHolidays({ action: "edit", id: "christmas", ...words }) === null && (() => { const x = h.holidaysIn(2027, JSON.parse(JSON.stringify(h.holidaySettings()))).find((d) => d.id === "christmas")!; return x.title === "Akwaaba!" && x.effect === undefined && x.edited; })());
  h.changeHolidays({ action: "reset", id: "christmas" });
  check("put back", h.holidaysIn(2027).find((d) => d.id === "christmas")!.effect === "snow");
  check("the day set by hand, for that year only", h.changeHolidays({ action: "edit", id: "eid-fitr", ...words, year: "2027", date: "2027-03-10" }) === null && day("eid-fitr", 2027) === "2027-03-10" && day("eid-fitr", 2028) === "2028-02-26");
  check("wrong days refused", !!h.changeHolidays({ action: "edit", id: "eid-fitr", ...words, year: "2027", date: "2028-03-10" }) && !!h.changeHolidays({ action: "add", name: "X", ...words, date: "02-30" }) && !!h.changeHolidays({ action: "add", name: "", ...words, date: "02-03" }));
  check("a day of one's own, across the new year", h.changeHolidays({ action: "add", name: "Our birthday", ...words, date: "12-30", days: 5, countries: ["Ghana", "Nowhere"] }) === null && names("Ghana", "2028-01-02T12:00Z").some((x) => x.startsWith("own-")) && !names("Kenya", "2027-12-30T12:00Z").length, names("Ghana", "2028-01-02T12:00Z"));
  const own = h.holidaySettings().own![0].id;
  check("deleted", h.changeHolidays({ action: "delete", id: own }) === null && !h.holidaySettings().own!.length && !!h.changeHolidays({ action: "delete", id: "christmas" }));

  // ---- where it shows ----
  const realNow = Date.now;
  const on = <T,>(iso: string, fn: () => T): T => { Date.now = () => at(iso); try { return fn(); } finally { Date.now = realNow; } };
  const t = s.createTenant({ name: "Ama Wifi", ownerAccountId: "o" });
  (s.currentDatabase() as { accounts: unknown[] }).accounts.push({ id: "o", email: "a@b.test", role: "admin", tenantId: t.id, phone: "0240000001", passwordHash: "", createdAt: "" });
  await s.withTenant(t.id, async () => {
    const shows = (who: "site" | "dashboards" | "portal", iso: string, zone = "Africa/Accra") => on(iso, () => a.liveFor(who, who === "site" ? null : t.id, zone).map((x) => x.title));
    check("shown in all three places by default", (["site", "dashboards", "portal"] as const).every((w) => shows(w, "2027-03-06T12:00Z").join() === "Happy Independence Day, Ghana!"));
    check("this Christmas: once in each place", (["site", "dashboards", "portal"] as const).every((w) => shows(w, "2026-12-26T12:00Z").join() === "Merry Christmas!"));
    h.changeHolidays({ action: "settings", hidePortals: true });
    check("one place off", shows("portal", "2027-03-06T12:00Z").length === 0 && shows("site", "2027-03-06T12:00Z").length === 1);
    h.changeHolidays({ action: "settings", hidePortals: false, off: true });
    check("all off", shows("site", "2027-03-06T12:00Z").length === 0);
    h.changeHolidays({ action: "settings", off: false });

    // ---- texts ----
    const V = (code: string, phone: string | null, x: Record<string, unknown> = {}) => ({ code, status: "Used", packageName: "Day", saleType: "Counter Sale", redeemerPhone: phone, generatedAtMs: 1, activatedAtMs: 5, ...x });
    s.setState("vouchers", [V("A", "0241111111"), V("B", "+233241111111", { activatedAtMs: 9 }), V("C", "0242222222"), V("D", "0249999999", { saleType: "Online" }), V("E", null)], "t");
    check("each number once, none of an online buyer", g.customers().map((c) => c.phone).join() === "+233241111111,0242222222", g.customers());
    s.savePayment({ id: "p1", status: "paid", phone: "0249999999", amount: 5, currency: "GHS", packageName: "Day", createdAt: new Date().toISOString(), buyerType: "device", routerIp: null, marketingOptIn: true } as never);
    s.savePayment({ id: "p2", status: "paid", phone: "0248888888", amount: 5, currency: "GHS", packageName: "Day", createdAt: new Date().toISOString(), buyerType: "device", routerIp: null } as never);
    const cookie = (x: Record<string, unknown>) => `${auth.SESSION_COOKIE}=${auth.createSessionToken({ email: "a@b.test", tid: t.id, ...x } as never)}`;
    const owner = { sub: "o", role: "admin" };
    const ask = async (body?: unknown, x: Record<string, unknown> = owner) => { const init = { headers: { "content-type": "application/json", cookie: cookie(x) } }; const r = body ? await route.POST(new Request("http://x.test/", { ...init, method: "POST", body: JSON.stringify(body) })) : await route.GET(new Request("http://x.test/", init)); return { status: r.status, body: (await r.json()) as Record<string, never> }; };
    const settle = () => new Promise((r) => setTimeout(r, 60));
    check("an agent cannot", (await ask(undefined, { sub: "ama", role: "agent" })).status === 403);
    check("premium: looking is free, sending, a day by itself and the login page are not", (await ask()).body.premium === (false as never) && (await ask({ action: "send", text: "Hi", keys: ["241111111"] })).status === 402 && (await ask({ action: "auto", id: "easter", on: true })).status === 402 && (await ask({ action: "portal", on: true, title: "Hi", until: "2099-01-01" })).status === 402 && texts.length === 0);
    pricing.setPricing({ extras: { wishes: 50 } });
    check("a price alone does not open it, not in the free period either", !g.wishesOn());
    pricing.giveExtra(t.id, "wishes", 0);
    check("given or bought: open", g.wishesOn() && (await ask()).body.premium === (true as never));
    check("no SMS account: nothing is sent", (await ask({ action: "send", text: "Hi", keys: ["241111111"] })).status === 409 && texts.length === 0);
    s.setState("smsSettings", { enabled: true, gateway: "hubtel", creds: { hubtel: { username: "u", apiSecret: "x" } } }, "t");
    let r = await ask({ action: "send", kind: "greeting", holiday: "easter", text: "Happy Easter from {business}", keys: ["241111111"], numbers: ["0243333333"] });
    await settle();
    check("to the ticked customer, with the name filled in; a number that is no customer is left out", r.status === 200 && texts.length === 1 && texts.every((x) => x.text === "Happy Easter from Ama Wifi") && g.sends()[0].sent === 1 && g.sends()[0].done, [texts, g.sends()]);
    check("a number of an online buyer cannot be picked by hand", (await ask({ action: "send", text: "Hi", keys: ["249999999"] })).status === 409);
    await ask({ action: "stop", key: "242222222", on: true });
    h.changeHolidays({ action: "settings", smsOnline: false });
    r = await ask({ action: "send", kind: "promo", text: "Half price", keys: ["241111111", "242222222"], online: true });
    await settle();
    check("not to who wants no more texts, nor to online buyers while that is off", texts.length === 2 && texts[1].to.endsWith("241111111"), texts);
    h.changeHolidays({ action: "settings", smsOnline: true });
    r = await ask({ action: "send", kind: "promo", text: "Half price", keys: [], online: true });
    await settle();
    const seen = JSON.stringify([(await ask()).body, s.listSms(50), access.redactForRead({ ...owner, email: "", exp: 0, tid: t.id } as never, "activityLog", s.getState("activityLog")?.value)]);
    check("when allowed: only the buyer who ticked offers, and the number shows nowhere", texts.length === 3 && texts[2].to.endsWith("249999999") && !seen.includes("49999999") && (await ask()).body.onlineOffers === (1 as never), seen.match(/.{40}49999999.{20}/)?.[0]);
    check("the list with who got it cannot be read on its own", !access.canRead({ ...owner, email: "", exp: 0 } as never, "greetingSends") && !access.canWrite({ ...owner, email: "", exp: 0 } as never, "greetingAuto"));

    await ask({ action: "send", kind: "greeting", holiday: "easter", text: "Happy Easter", keys: [], online: true });
    await settle();
    check("a holiday greeting goes to everyone who bought online", texts.length === 5 && (await ask()).body.online === (2 as never), texts);

    // ---- on the login page ----
    const portal = (iso: string) => on(iso, () => a.liveFor("portal", t.id, "Africa/Accra")).map((x) => x.title);
    check("a wish without words or with a day that is over is refused", (await ask({ action: "portal", on: true, until: "2099-01-01" })).status === 400 && (await ask({ action: "portal", on: true, title: "Hi", until: "2020-01-01" })).status === 400);
    check("the own wish is saved", (await ask({ action: "portal", on: true, title: "Thank you from {business}", message: "x", sticker: "🎁", effect: "confetti", until: "2099-01-05" })).status === 200);
    const wish = on("2027-03-06T12:00Z", () => a.liveFor("portal", t.id, "Africa/Accra"))[0];
    check("shown first on its login page as a banner, with the name, up to its last day", wish?.title === "Thank you from Ama Wifi" && wish.display === "strip" && portal("2099-01-05T23:00Z")[0] === "Thank you from Ama Wifi" && !portal("2099-01-06T00:10Z").length, wish);
    await ask({ action: "portal", on: true, title: "merry christmas!", until: "2099-01-05" });
    check("the same wish from both shows once", portal("2027-12-25T12:00Z").join() === "merry christmas!", portal("2027-12-25T12:00Z"));
    check("not on the landing page, nor on dashboards", !shows("site", "2027-02-02T12:00Z").length && !shows("dashboards", "2027-02-02T12:00Z").length);
    const other = s.createTenant({ name: "Kofi Wifi", ownerAccountId: "k" });
    check("nor on another business's login page", !s.withTenant(other.id, () => on("2027-02-02T12:00Z", () => a.liveFor("portal", other.id, "Africa/Accra"))).length);
    pricing.takeExtra(t.id, "wishes");
    check("taken back: it stops, and can still be switched off", !portal("2027-02-02T12:00Z").length && (await ask({ action: "portal", on: false })).status === 200);
    pricing.giveExtra(t.id, "wishes", 0);
    check("switched off", !portal("2027-02-02T12:00Z").length);

    // ---- wishes of the super admin ----
    const xmas = on("2026-12-26T12:00Z", () => (["site", "dashboards", "portal", "agents"] as const).map((w) => a.liveFor(w, w === "site" ? null : t.id, "Africa/Accra")));
    check("one wish in all four places, a banner on the dashboards", xmas.every((l) => l.length === 1) && xmas[1][0].display === "strip" && xmas[3][0].display === "strip", xmas);
    h.changeHolidays({ action: "settings", display: "popup" });
    const when = "2027-01-01T12:00Z";
    check("a pop-up can be chosen for the landing page, never for dashboards", on(when, () => a.liveFor("site", null, "Africa/Accra"))[0]?.display === "popup" && on(when, () => a.liveFor("dashboards", t.id))[0]?.display === "strip");
    h.changeHolidays({ action: "settings", display: "strip" });
    // Closed once = gone for that person, on every device, until the next year's.
    const sees = (who: string, iso: string, as: "dashboards" | "agents" = "dashboards") => on(iso, () => a.liveFor(as, t.id).filter(a.notClosed(who))).map((x) => x.title);
    const id = on(when, () => a.liveFor("dashboards", t.id))[0]!.id;
    check("everybody gets the new year wish", sees("me", when).length === 1 && sees("other", when).length === 1);
    on(when, () => { a.closeNotice("dashboards", t.id, "me", id); a.closeNotice("dashboards", t.id, "me", id); a.closeNotice("dashboards", t.id, "me", "nonsense"); });
    check("closed: gone for good for that person only", !sees("me", when).length && !sees("me", "2027-01-02T09:00Z").length && sees("other", when).length === 1 && (s.getState("closedNotices")?.value as Record<string, string[]>).me.length === 1);
    check("next year there is a new one", sees("me", "2028-01-01T12:00Z").length === 1);
    check("who closed what is not readable", !access.canRead({ ...owner, email: "", exp: 0 } as never, "closedNotices") && !access.canWrite({ ...owner, email: "", exp: 0 } as never, "closedNotices"));

    // ---- by itself ----
    texts.length = 0;
    await g.sendHolidayTexts(at("2027-03-06T10:00Z"));
    check("nothing goes by itself until a day is switched on", texts.length === 0);
    check("switched on", (await ask({ action: "auto", id: "ghana-independence-day", on: true })).status === 200);
    await g.sendHolidayTexts(at("2027-03-06T07:59Z")); await g.sendHolidayTexts(at("2027-03-05T12:00Z")); await g.sendHolidayTexts(at("2027-03-08T12:00Z"));
    check("not before 8:00 nor on another day", texts.length === 0, texts);
    await g.sendHolidayTexts(at("2027-03-06T08:01Z")); await g.sendHolidayTexts(at("2027-03-06T08:02Z"));
    check("on the day, once", texts.length === 3 && texts[0].text.startsWith("Happy Independence Day, Ghana!") && texts[0].text.endsWith("From Ama Wifi"), texts);
    await g.sendHolidayTexts(at("2028-03-06T09:00Z"));
    check("and again next year", texts.length === 6);
    pricing.takeExtra(t.id, "wishes");
    await g.sendHolidayTexts(at("2030-03-06T09:00Z"));
    check("nothing goes by itself once it is no longer premium", texts.length === 6);
    pricing.giveExtra(t.id, "wishes", 0);
    h.changeHolidays({ action: "settings", smsOff: true });
    check("switched off by the super admin", (await ask()).status === 403 && (await ask({ action: "send", text: "x", keys: ["241111111"] })).status === 403 && g.sendHolidayTexts(at("2029-03-06T09:00Z")) === undefined);
    h.changeHolidays({ action: "settings", smsOff: false });

    // ---- many ----
    s.setState("vouchers", Array.from({ length: 3000 }, (_, i) => V(`M${i}`, `024${String(1000000 + i)}`)), "t");
    texts.length = 0;
    const all = g.customers().filter((c) => !c.stopped).length;
    const many = g.startSend(g.customers(), "Hi", { kind: "greeting" });
    check("a second one waits", "error" in g.startSend(g.customers(), "Hi", { kind: "greeting" }));
    if ("finished" in many) await many.finished;
    check("3,000 customers", all >= 3000 && texts.length === all && g.sends()[0].sent === all && g.sends()[0].done, g.sends()[0].sent);
    texts.length = 0; gateway = 402;
    const broke = g.startSend(g.customers(), "Hi", { kind: "greeting" });
    if ("finished" in broke) await broke.finished;
    check("the SMS balance is finished: it stops and says so", texts.length < 20 && g.sends()[0].failed === all && /402/.test(g.sends()[0].detail ?? ""), g.sends()[0]);
  });
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
