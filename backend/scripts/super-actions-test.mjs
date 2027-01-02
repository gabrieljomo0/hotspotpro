// Super admin, every other page: each action is done, then read back where it matters (the public page, the
// business's own side), and the money and counts are compared with the raw records.
// Starts the built backend on a throw-away data folder.
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const data = fs.mkdtempSync(path.join(os.tmpdir(), "hsp-super2-"));
const port = 6300 + Math.floor(Math.random() * 400);
const base = `http://127.0.0.1:${port}`;
const env = { ...process.env, PORT: String(port), HOTSPOTPRO_DATA_DIR: data, HOTSPOTPRO_LOG: "off", HOTSPOTPRO_RADIUS: "off", NODE_ENV: "development" };
for (const k of ["SUPABASE_URL", "PAYSTACK_SECRET_KEY", "RESEND_API_KEY"]) delete env[k];
let out = "", child;
let pass = 0, failed = 0;
const check = (name, ok, extra = "") => { ok ? pass++ : failed++; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : "  " + JSON.stringify(extra)?.slice(0, 700)}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const call = async (method, url, body, cookie = "") => {
  const r = await fetch(base + url, { method, headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, body: await r.json().catch(() => ({})), cookie: (r.headers.getSetCookie?.() ?? []).map((c) => c.split(";")[0]).filter((c) => !c.endsWith("=")).join("; ") };
};
async function start() {
  child = spawn(process.execPath, ["dist/server.mjs"], { cwd: dir, env, stdio: ["ignore", "pipe", "pipe"] });
  child.stdout.on("data", (d) => (out += d));
  child.stderr.on("data", (d) => (out += d));
  for (let i = 0; i < 60; i++) { try { if ((await fetch(base + "/api/health")).ok) return; } catch {} await sleep(250); }
  throw new Error("the server did not start");
}
const stop = async () => { const gone = new Promise((r) => child.once("exit", r)); child.kill("SIGTERM"); await gone; };
const DAY = 86_400_000;

try {
  await start();
  const reg = async (name, email, more = {}) => (await call("POST", "/api/auth/register", { name: `${name} Owner`, businessName: name, email, password: "a-password-1", ...more })).cookie;
  const top = await reg("Site", "site@x.test");
  const ama = await reg("Ama Net", "ama@x.test");
  const kojo = await reg("Kojo Net", "kojo@x.test");
  const sup = (method, url, body, who = top) => call(method, `/api/super/${url}`, body, who);
  const save = (key, value, who) => call("PUT", `/api/state/${key}`, { value }, who);
  const ids = Object.fromEntries((await sup("GET", "tenants")).body.tenants.map((t) => [t.name, t.id]));

  // ---- nobody else may ----
  const pages = ["overview", "builders", "tenants", "people", "contacts", "contact-book", "payments", "activity", "events", "sms", "earnings", "requests", "referrals", "routers", "network", "announcements", "holidays", "courses", "learners", "shop", "estimates", "plan-packages", "installer-apps", "isp", "subscribers", "support", "site", "features", "connections", "settings", "account"];
  const denied = await Promise.all(pages.flatMap((p) => [sup("GET", p, undefined, ama), sup("GET", p, undefined, "")]));
  const opened = await Promise.all(pages.map((p) => sup("GET", p)));
  check("every page's data opens for the super admin", opened.every((r) => r.status === 200), pages.filter((_, i) => opened[i].status !== 200));
  check("…and for nobody else", denied.every((r) => r.status === 401 || r.status === 403), denied.map((r) => r.status));

  // ---- landing menu and website ----
  const site = async () => (await call("GET", "/api/site")).body;
  const s0 = (await sup("GET", "site")).body;
  let r = await sup("POST", "site", { action: "save", nav: { ...s0.nav, shop: false, installers: false, team: false, plan: false, schoolghana: false }, customNav: [{ label: "Book us", url: "", show: true }, { label: "Hidden", url: "/x", show: false }], shopUrl: "" });
  let s = await site();
  check("menu switches reach the landing page", r.status === 200 && [s.nav.shop, s.nav.installers, s.nav.team, s.nav.plan, s.nav.schoolghana].every((x) => x === false) && s.nav.pricing === true, s.nav);
  check("an extra menu item shows, a hidden one does not", s.customNav.length === 1 && s.customNav[0].label === "Book us" && s.customNav[0].comingSoon === true, s.customNav);
  const buyer = (await call("POST", "/api/shop/account", { name: "Buyer", phone: "0241112223", reach: "sms" })).cookie;
  check("a page that is off takes no orders or invoices", (await call("POST", "/api/shop/order", { items: [] }, buyer)).status === 400 && (await call("POST", "/api/plan/estimate", {}, buyer)).body.message?.includes("closed"));
  check("installer access can still be asked for from a dashboard", !/closed/.test((await call("POST", "/api/installers/apply", {}, ama)).body.message ?? "closed"));
  check("a menu address that is no address is refused", (await sup("POST", "site", { action: "save", customNav: [{ label: "Bad", url: "javascript:alert(1)" }] })).status === 400);
  await sup("POST", "site", { action: "save", nav: s0.nav, customNav: [] });
  r = await sup("POST", "site", {
    action: "save", faq: [{ q: "How long?", a: "One day." }], pricing: { freeMonths: 2 }, support: { whatsapp: "0241234567", email: "help@x.test" },
    teams: [{ name: "Desk", members: [{ name: "Esi", role: "Lead" }], onSite: true, onDashboards: false }, { name: "Inside", members: [{ name: "Yaw", role: "Help" }], onSite: false, onDashboards: true }],
  });
  s = await site();
  const inside = (await call("GET", "/api/support-team", undefined, ama)).body;
  check("FAQ, free months and support contacts reach the site", s.faq[0]?.q === "How long?" && s.pricing.freeMonths === 2 && s.support.whatsapp && s.nav.shop === true, s);
  check("each team shows only where it is ticked", s.teams.map((t) => t.name).join() === "Desk" && inside.teams?.map((t) => t.name).join() === "Inside", [s.teams, inside]);
  await sup("POST", "site", { action: "charging", on: true });
  check("charging on shows on the landing page and to a business", (await site()).charging === true && (await sup("GET", `tenants/${ids["Ama Net"]}`)).body.tenant.subscription.mode === "trial");
  await sup("POST", "site", { action: "charging", on: false });
  check("…and off makes it free again", (await site()).charging === false && (await sup("GET", `tenants/${ids["Ama Net"]}`)).body.tenant.subscription.mode === "free");
  await sup("POST", "site", { action: "siteblock", on: true, price: 7, freeDays: 3 });
  const sb = (await sup("GET", "site")).body.siteBlock;
  check("site blocking price and free days are kept", sb.charging === true && sb.price === 7 && sb.freeDays === 3, sb);

  // ---- settings ----
  await sup("PATCH", "settings", { signupOpen: false });
  check("sign-up off refuses a new business", (await call("POST", "/api/auth/register", { name: "No", businessName: "No", email: "no@x.test", password: "a-password-1" })).status >= 400);
  await sup("PATCH", "settings", { signupOpen: true });
  check("sign-up on lets one in", !!(await reg("Late Net", "late@x.test")));
  await sup("PATCH", "settings", { ownersGroupLink: "https://chat.whatsapp.com/AbCdEf123456", watermark: true, publicPages: true, deviceAlerts: { sms: false, email: false, phone: "0241234567" } });
  const st = (await sup("GET", "settings")).body.settings;
  check("group link, watermark, public pages and device alerts are kept", st.ownersGroupLink?.endsWith("AbCdEf123456") && st.watermark && st.publicPages && st.deviceAlerts.sms === false && st.deviceAlerts.phone === "0241234567", st);
  check("the group link reaches the owners, a wrong one is refused", (await call("GET", "/api/community", undefined, ama)).body.join?.endsWith("AbCdEf123456") && (await sup("PATCH", "settings", { ownersGroupLink: "https://bad.test/x" })).status === 400);

  // ---- features ----
  const feature = async (who, key) => { const b = (await call("GET", "/api/auth/me", undefined, who)).body; return JSON.stringify(b).includes(`"${key}"`); };
  await sup("POST", "features", { key: "slow-down", tenants: [ids["Ama Net"]] });
  check("early access goes to the chosen business only", (await feature(ama, "slow-down")) && !(await feature(kojo, "slow-down")), (await call("GET", "/api/auth/me", undefined, ama)).body);
  await sup("POST", "features", { key: "slow-down", released: true });
  check("released: every business has it", await feature(kojo, "slow-down"));
  await sup("POST", "features", { key: "slow-down", released: false });
  await sup("POST", "features", { key: "slow-down", tenants: [] });
  check("taken back: nobody has it", !(await feature(kojo, "slow-down")) && !(await feature(ama, "slow-down")));
  await sup("POST", "features", { key: "slow-down", check: "one", done: true });
  check("a ticked step is kept", (await sup("GET", "features")).body.features["slow-down"].checks?.includes("one"));
  // Not released yet: seen in the super admin's own business and in testing accounts only.
  const whoami = async (who) => (await call("GET", "/api/auth/me", undefined, who)).body;
  const openAs = async (id) => { const v = await sup("POST", "view", { tenantId: id }); return `${top}; ${v.cookie}`; };
  const ownMe = await whoami(top);
  check("the super admin's own business shows it, tagged as testing", ownMe.testing.includes("slow-down") && !ownMe.features.includes("slow-down"), ownMe);
  const kojoMe = await whoami(kojo), kojoOpened = await whoami(await openAs(ids["Kojo Net"]));
  check("an owner sees nothing that is not released", !kojoMe.testing.length && !kojoMe.features.includes("slow-down"), kojoMe);
  check("…and the super admin inside that business sees exactly the same", kojoOpened.viewing?.id === ids["Kojo Net"] && !kojoOpened.testing.length && kojoOpened.features.join() === kojoMe.features.join(), kojoOpened);
  await sup("POST", "features", { key: "slow-down", tenants: [ids["Kojo Net"]] });
  const earlyMe = await whoami(await openAs(ids["Kojo Net"]));
  check("a feature given early shows there too, as an ordinary one", earlyMe.features.includes("slow-down") && !earlyMe.testing.length, earlyMe);
  await sup("POST", "features", { key: "slow-down", tenants: [] });
  await sup("PATCH", `tenants/${ids["Kojo Net"]}`, { testing: true });
  const tester = await whoami(kojo), testerOpened = await whoami(await openAs(ids["Kojo Net"]));
  check("a testing account has every feature, the unreleased ones tagged", tester.features.includes("slow-down") && tester.testing.includes("slow-down") && testerOpened.testing.join() === tester.testing.join() && !(await whoami(ama)).testing.length, tester);
  check("an owner cannot make their own account a testing one", [401, 403].includes((await call("PATCH", `/api/super/tenants/${ids["Ama Net"]}`, { testing: true }, ama)).status));
  await sup("PATCH", `tenants/${ids["Kojo Net"]}`, { testing: false });
  check("switched off, it is an ordinary account again", !(await feature(kojo, "slow-down")));

  // ---- notice for one business ----
  const notices = async (who) => (await call("GET", "/api/announcements?for=dashboards", undefined, who)).body.announcements ?? [];
  const note = (await sup("POST", "announcements", { action: "create", title: "Only Ama", message: "Hi", onDashboards: true, tenantIds: [ids["Ama Net"]] })).body.announcement;
  check("a notice for one business is seen by that business only", (await notices(ama)).some((a) => a.id === note.id) && !(await notices(kojo)).some((a) => a.id === note.id), await notices(ama));

  // ---- shop ----
  const item = (await sup("POST", "shop", { action: "save", product: { name: "Test AP", category: "Access points", price: 100, stock: 5 } })).body.product;
  const order = (qty) => call("POST", "/api/shop/order", { items: [{ productId: item.id, qty }], name: "Buyer", phone: "0241112223", region: "Accra", address: "Street 1" }, buyer);
  const stock = async () => (await sup("GET", "shop")).body.products.find((p) => p.id === item.id)?.stock;
  const o1 = (await order(2)).body.order;
  check("an order takes stock and has the right total", o1?.total === 200 && (await stock()) === 3 && (await order(9)).status === 400, o1);
  await sup("POST", "shop", { action: "status", id: o1.id, status: "cancelled" });
  check("cancelling puts the stock back", (await stock()) === 5);
  await sup("POST", "shop", { action: "status", id: o1.id, status: "shipped" });
  check("un-cancelling takes it again", (await stock()) === 3 && (await sup("GET", "shop")).body.orders[0].status === "shipped");
  await sup("POST", "shop", { action: "save", product: { ...item, show: false } });
  check("a hidden item is not in the shop", !(await call("GET", "/api/shop")).body.products?.some((p) => p.id === item.id) && (await order(1)).status === 400);
  await sup("POST", "shop", { action: "removeOrder", id: o1.id });
  await sup("POST", "shop", { action: "remove", id: item.id });
  const shop = (await sup("GET", "shop")).body;
  check("an order and an item can be deleted", !shop.orders.length && !shop.products.some((p) => p.id === item.id));

  // ---- hotspot plan ----
  r = await sup("POST", "site", { action: "save", planPrices: { ...s0.planPrices, router: 2000 } });
  const plan = (await call("GET", "/api/plan")).body;
  check("a plan price reaches the public page", r.status === 200 && JSON.stringify(plan).includes("2000"), r.body);
  const est = (await call("POST", "/api/plan/estimate", { typeId: "pt_shop", users: 20, name: "Kofi", phone: "0241112223", location: "Accra", region: "Ghana" }, buyer)).body.estimate;
  check("an invoice reaches the super admin with the sum of its lines", !!est && (await sup("GET", "estimates")).body.estimates.some((e) => e.id === est.id && Math.abs(e.lines.reduce((n, l) => n + l.total, 0) - e.total) < 0.01), est);
  await sup("POST", "estimates", { action: "remove", id: est?.id });
  check("…and can be removed", !(await sup("GET", "estimates")).body.estimates.length);
  const packs = (await sup("GET", "plan-packages")).body.packages;
  await sup("POST", "plan-packages", { packages: packs.slice(0, 1).map((p) => ({ ...p, name: "My setup" })) });
  check("a ready-made setup is changed on the public page", JSON.stringify((await call("GET", "/api/plan")).body).includes("My setup"));
  await sup("POST", "plan-packages", { reset: true });
  check("…and reset", (await sup("GET", "plan-packages")).body.packages.length === packs.length);

  // ---- courses and learners ----
  const c = (await sup("POST", "courses", { action: "create", title: "Paid course", price: 50 })).body.course;
  await sup("POST", "courses", { action: "lessons", id: c.id, lessons: [{ title: "One", videoUrl: "https://youtu.be/dQw4w9WgXcQ" }] });
  check("a course is on the Learn page, its lesson video is not", (await call("GET", "/api/courses")).body.courses.some((x) => x.id === c.id) && !JSON.stringify((await call("GET", "/api/courses")).body).includes("dQw4w9WgXcQ"));
  const learner = (await call("POST", "/api/learn/register", { name: "Adwoa", email: "learn@x.test", password: "a-password-1" })).cookie;
  const lr = (await sup("GET", "learners")).body.learners[0];
  const mine = async () => (await call("GET", "/api/learn/me", undefined, learner));
  await sup("POST", "learners", { action: "grant", learnerId: lr.id, courseId: c.id });
  check("a course given by hand opens for the learner", JSON.stringify((await mine()).body).includes("dQw4w9WgXcQ"), (await mine()).body);
  await sup("POST", "learners", { action: "remove", learnerId: lr.id, courseId: c.id });
  check("…and closes when taken away", !JSON.stringify((await mine()).body).includes("dQw4w9WgXcQ"));
  await sup("POST", "learners", { action: "suspend", learnerId: lr.id, suspended: true });
  check("a learner switched off is out", (await mine()).status >= 400 && (await call("POST", "/api/learn/login", { email: "learn@x.test", password: "a-password-1" })).status >= 400);
  await sup("POST", "courses", { action: "delete", id: c.id });
  check("a deleted course is gone", !(await call("GET", "/api/courses")).body.courses.some((x) => x.id === c.id));

  // ---- certified installers ----
  await call("POST", "/api/installers/apply", { name: "Kwame Fix", phone: "0245556667", region: "Accra, Ghana", brands: ["MikroTik"] }, ama);
  const app = (await sup("GET", "installer-apps")).body.applications[0];
  const listed = async () => (await call("GET", "/api/installers")).body.installers.some((x) => x.name === "Kwame Fix");
  const before = await listed();
  await sup("POST", "installer-apps", { action: "approve", id: app?.id });
  const after = await listed();
  await sup("POST", "installer-apps", { action: "reject", id: app?.id });
  check("an installer is listed only while approved", !before && after && !(await listed()), app);

  // ---- help tickets and gateway requests ----
  await call("POST", "/api/support", { subject: "Help", text: "My router is off" }, ama);
  const ticket = (await sup("GET", "support")).body.tickets[0];
  await sup("POST", "support", { ticketId: ticket?.id, text: "Restart it" });
  const own = (await call("GET", "/api/support", undefined, ama)).body;
  check("a ticket reaches the super admin and the answer comes back", ticket?.messages[0].text === "My router is off" && JSON.stringify(own).includes("Restart it") && !JSON.stringify((await call("GET", "/api/support", undefined, kojo)).body).includes("Restart it"));
  await save("paymentGatewayRequests", [{ id: "g1", gatewayName: "PayX", reason: "local cards", requestedAt: new Date().toISOString() }], ama);
  const g = (await sup("GET", "requests")).body.gateways[0];
  await sup("PATCH", "requests", { key: g?.key, handled: true });
  check("a gateway request comes in and can be ticked off", g?.gatewayName === "PayX" && !g.handled && (await sup("GET", "requests")).body.gateways[0].handled, g);

  // ---- open a business and come back ----
  const view = await sup("POST", "view", { tenantId: ids["Kojo Net"] });
  const inKojo = `${top}; ${view.cookie}`;
  await save("packages", [{ id: "k1", name: "Kojo day", price: "GH\u20b5 3", status: "Active" }], inKojo);
  check("“Open its dashboard” changes that business, not your own", JSON.stringify((await call("GET", "/api/state/packages", undefined, kojo)).body).includes("Kojo day") && !JSON.stringify((await call("GET", "/api/state/packages", undefined, top)).body).includes("Kojo day"));

  // ---- the people list ----
  await save("agents", [{ id: "ag1", name: "Abena Agent", email: "abena@x.test", status: "Active", role: "Agent" }], ama);
  await call("PUT", "/api/state/systemUsers", { value: [{ id: "u1", name: "Sam Staff", email: "sam@x.test", role: "manager", status: "Active", password: "staff-password-1", allSites: true }] }, ama);
  const people = (await sup("GET", "people")).body.people;
  check("People lists owners, agents and staff with their business", ["Ama Net Owner", "Abena Agent", "Sam Staff"].every((n) => people.some((p) => p.name === n && p.business === "Ama Net")), people);

  // ---- suspend: owner, agent and staff are out ----
  await sup("PATCH", `tenants/${ids["Ama Net"]}`, { status: "suspended" });
  check("a suspended business is locked out", (await call("GET", "/api/state/packages", undefined, ama)).status >= 400 && (await call("POST", "/api/auth/login", { email: "ama@x.test", password: "a-password-1" })).status >= 400);
  await sup("PATCH", `tenants/${ids["Ama Net"]}`, { status: "active" });
  check("…and back in after reactivating", (await call("GET", "/api/state/agents", undefined, ama)).status === 200);

  // ---- the numbers, against raw records ----
  await sleep(1500);
  await stop();
  const file = path.join(data, "db.json");
  const db = JSON.parse(fs.readFileSync(file, "utf8"));
  const now = Date.now(), iso = (ms) => new Date(ms).toISOString();
  const tenants = Array.isArray(db.tenants) ? db.tenants : Object.values(db.tenants);
  const T = (n) => tenants.find((t) => t.id === ids[n]);
  const month0 = Date.UTC(new Date(now).getUTCFullYear(), new Date(now).getUTCMonth(), 1);
  const raw = [["Ama Net", now - 1000, 40, "GHS"], ["Ama Net", month0 - 5 * DAY, 60, "GHS"], ["Kojo Net", now - 2000, 25, "NGN"], ["Kojo Net", now - 200 * DAY, 10, "GHS"]];
  raw.forEach(([n, at, amount, currency], i) => { const t = T(n); t.billing = { ...(t.billing ?? {}), payments: [...(t.billing?.payments ?? []), { reference: `r${i}`, at: iso(at), amount, currency, months: 1, channel: "card", auto: false }] }; });
  T("Kojo Net").referredBy = ids["Ama Net"]; T("Kojo Net").referredAt = iso(now - 3 * DAY);
  T("Ama Net").referralEarnings = [{ id: "e1", at: iso(now), fromTenantId: ids["Kojo Net"], fromName: "Kojo Net", months: 1, paid: 1000, commission: 100 }];
  const slot = db.data[ids["Ama Net"]];
  slot.payments = [["paid", 5, 0], ["paid", 7, 3], ["pending", 9, 0], ["failed", 11, 0]].map(([status, amount, ago], i) => ({ id: `p${i}`, tenantId: ids["Ama Net"], status, amount, currency: "GHS", phone: "0240000000", network: "MTN", packageName: "Daily", gateway: "paystack", createdAt: iso(now - ago * DAY - 1000), updatedAt: iso(now - ago * DAY - 1000) }));
  fs.writeFileSync(file, JSON.stringify(db));
  await start();
  const e = (await sup("GET", "earnings")).body;
  const sum = (from, cur) => raw.filter(([, at, , c2]) => at >= from && c2 === cur).reduce((n, [, , a]) => n + a, 0);
  check("earnings: today, this month, 30 days and all time match the payments", e.totals?.all.GHS === 110 && e.totals.all.NGN === 25 && e.totals.month.GHS === sum(month0, "GHS") && e.totals.last30.GHS === sum(now - 30 * DAY, "GHS") && e.payments.length === 4, e.totals);
  const pay = (await sup("GET", "payments?limit=1000")).body.payments;
  const ov = (await sup("GET", "overview")).body;
  check("customer payments are all there, the newest first", pay.length === 4 && pay.every((p, i) => !i || pay[i - 1].createdAt >= p.createdAt), pay);
  check("overview: paid, pending and money match them", ov.totals.paymentsPaid === 2 && ov.totals.paymentsPending === 1 && ov.totals.revenue.GHS === 12, ov.totals);
  check("overview: businesses, agents and accounts match", ov.totals.businesses === 4 && ov.totals.agents === 1 && ov.totals.accounts === 4 && ov.signups.reduce((n, d) => n + d.count, 0) === 4, ov.totals);
  const one = (await sup("GET", `tenants/${ids["Ama Net"]}`)).body;
  check("the business page shows the same money", one.tenant.stats.revenue.GHS === 12 && one.payments.length === 4 && one.tenant.billing.paidCount === 2, one.tenant.stats);
  const ref = (await sup("GET", "referrals")).body.referrals[0];
  check("referral: who, by whom and how much", ref?.business === "Kojo Net" && ref.referrer === "Ama Net" && ref.paid === 1000 && ref.commission === 100, ref);

  // ---- referral withdrawal ----
  r = await call("POST", "/api/business/referrals/withdraw", { amount: 60, method: "MTN MoMo", account: "0241234567", accountName: "Ama" }, ama);
  const w = (await sup("GET", "requests")).body.withdrawals[0];
  const settled = await sup("PATCH", "referrals", { tenantId: w?.tenantId, id: w?.id, status: "rejected", note: "wrong name" });
  const back = (await call("GET", "/api/business/referrals", undefined, ama)).body;
  check("a rejected withdrawal gives the money back to the balance", w?.amount === 60 && settled.status === 200 && back.available === 100 && back.withdrawals?.[0].note === "wrong name", [r.status, r.body, w, back]);
  check("it cannot be settled twice", (await sup("PATCH", "referrals", { tenantId: w?.tenantId, id: w?.id, status: "paid" })).status === 409);

  // ---- clear and delete ----
  check("your own business cannot be cleared", (await sup("POST", "clear", { ids: [ids.Site], what: "all", confirm: "Site" })).status === 400);
  await sup("POST", "clear", { ids: [ids["Kojo Net"]], what: "all", confirm: "Kojo Net" });
  check("“Clear everything” empties it and keeps the sign-in", !JSON.stringify((await call("GET", "/api/state/packages", undefined, kojo)).body).includes("Kojo day") && (await call("GET", "/api/auth/me", undefined, kojo)).status === 200);
  const late = (await sup("GET", "tenants")).body.tenants.find((t) => t.name === "Late Net");
  check("a delete needs the right name", (await sup("DELETE", `tenants/${late.id}`, { confirm: "late" })).status === 400);
  await sup("DELETE", `tenants/${late.id}`, { confirm: "Late Net" });
  check("a deleted business is gone and cannot sign in", !(await sup("GET", "tenants")).body.tenants.some((t) => t.name === "Late Net") && (await call("POST", "/api/auth/login", { email: "late@x.test", password: "a-password-1" })).status >= 400);

  // ---- own account ----
  const other = (await call("POST", "/api/auth/login", { email: "site@x.test", password: "a-password-1" })).cookie;
  await sleep(1100);
  check("a wrong current password changes nothing", (await sup("PATCH", "account", { currentPassword: "nope", newPassword: "another-pass-1" })).status === 403);
  const changed = await sup("PATCH", "account", { currentPassword: "a-password-1", newPassword: "another-pass-1", name: "Boss" });
  const here = changed.cookie || top;
  check("a new password keeps this browser in and signs the others out", changed.status === 200 && (await call("GET", "/api/super/account", undefined, here)).body.name === "Boss" && (await call("GET", "/api/super/account", undefined, other)).status === 403, [changed.status, !!changed.cookie, (await call("GET", "/api/super/account", undefined, here)).body, (await call("GET", "/api/super/account", undefined, other)).status]);
  const log = (await sup("GET", "activity?limit=1000", undefined, here)).body.entries;
  check("the activity log has the actions, by whom", ["settings", "feature", "suspended", "reactivated", "cleared", "deleted", "referral-withdrawal", "view-as"].every((t) => log.some((x) => x.type === t && x.actor === "site@x.test")), [...new Set(log.map((x) => x.type))]);
} catch (e) {
  check("super admin actions test ran", false, String(e?.stack ?? e));
} finally {
  child?.kill("SIGTERM");
  await sleep(500);
  fs.rmSync(data, { recursive: true, force: true });
}
console.log(`\n${pass} passed, ${failed} failed`);
if (failed) console.log(out.slice(-1500));
process.exit(failed ? 1 : 0);
