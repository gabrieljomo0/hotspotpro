// The super admin side: true numbers, safe messages, controls on one business and what the activity log says.
// Starts the built backend on a throw-away data folder.
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const data = fs.mkdtempSync(path.join(os.tmpdir(), "hsp-super-"));
const port = 5800 + Math.floor(Math.random() * 400);
const base = `http://127.0.0.1:${port}`;
const env = { ...process.env, PORT: String(port), HOTSPOTPRO_DATA_DIR: data, HOTSPOTPRO_LOG: "off", HOTSPOTPRO_RADIUS: "off", NODE_ENV: "development" };
delete env.SUPABASE_URL;
const child = spawn(process.execPath, ["dist/server.mjs"], { cwd: dir, env, stdio: ["ignore", "pipe", "pipe"] });
let out = "";
child.stdout.on("data", (d) => (out += d));
child.stderr.on("data", (d) => (out += d));
let pass = 0, failed = 0;
const check = (name, ok, extra = "") => { ok ? pass++ : failed++; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : "  " + JSON.stringify(extra)}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const call = async (method, url, body, cookie = "", extra = {}) => {
  const r = await fetch(base + url, { method, headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}), ...extra }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, body: await r.json().catch(() => ({})), cookie: (r.headers.getSetCookie?.() ?? []).map((c) => c.split(";")[0]).filter((c) => !c.endsWith("=")).join("; ") };
};
try {
  for (let i = 0; i < 60; i++) { try { if ((await fetch(base + "/api/health")).ok) break; } catch {} await sleep(250); }
  const top = (await call("POST", "/api/auth/register", { name: "Site Owner", businessName: "Site", email: "site@x.test", password: "site-password-1" })).cookie;
  const own = (await call("POST", "/api/auth/register", { name: "Ama Owner", businessName: "Ama Net", email: "ama@x.test", password: "ama-password-1" })).cookie;
  const save = (key, value, who = own) => call("PUT", `/api/state/${key}`, { value }, who);
  const sup = (method, url, body) => call(method, `/api/super/${url}`, body, top);
  const list = (await sup("GET", "tenants")).body.tenants;
  const ama = list.find((t) => t.name === "Ama Net"), mine = list.find((t) => t.own);
  const one = async () => (await sup("GET", `tenants/${ama.id}`)).body;
  check("the super admin sees every business, an owner none of it", list.length === 2 && !!mine && (await call("GET", "/api/super/tenants", undefined, own)).status === 403, list.length);

  // ---- numbers ----
  const now = Date.now(), DAY = 86_400_000;
  await save("routers", [
    { ip: "10.0.0.1", name: "Main", status: "Online", disconnected: true, provisioningStatus: "Provisioned", provisioningToken: "tok-super-1234567", siteId: "gone" },
    { ip: "10.0.0.2", name: "New", status: "Offline", provisioningStatus: "Pending" },
  ]);
  let d = await one();
  check("a router that is off is not counted as online, whatever was saved about it", d.tenant.stats.routersOnline === 0 && d.routersLive.every((r) => r.live !== "online"), d.tenant.stats);
  check("one set-up router off, one still being set up: help says one router is off", d.tenant.help.some((h) => h.text === "Router offline"), d.tenant.help);
  check("a router of a deleted site is still shown", d.siteView.some((s) => s.name === "No site" && s.routers.length === 2), d.siteView);
  await save("routerEnabled", { "10.0.0.1": false });
  check("a router the owner switched off is not a fault", !(await one()).tenant.help.some((h) => h.code === "routers-offline"));
  await save("packages", [{ id: "p1", name: "Daily", price: "GH\u20b5 5", durationValue: 1, durationUnit: "Days", status: "Active", validity: "1 day" }]);
  await save("agents", [{ id: "a1", name: "Kofi", status: "Active", role: "Agent", routerIp: "10.0.0.1", walletBalance: 0 }]);
  const v = (code, ms, more = {}) => ({ code, packageName: "Daily", status: "Available", saleType: "Counter Sale", agentId: "a1", batchId: "b1", generatedAt: "05/12/2026, 14:05:00", generatedAtMs: ms, ...more });
  const used = { status: "Used", usedAtMs: now - 3600_000 };
  await save("vouchers", [v("OLD", now - 9 * DAY, used), v("GIFT", now - 2 * DAY, { ...used, saleType: "Giveaway" }), v("GONE", now - 2 * DAY, { status: "Expired" }), v("NEW", now - DAY)]);
  await save("voucherBatches", [{ id: "b1", packageName: "Daily", count: 4, agentId: "a1", createdAt: "no date" }]);
  const page = await sup("GET", `tenants/${ama.id}`);
  check("a date that cannot be read does not break the business page", page.status === 200, page.status);
  const kofi = page.body.siteView?.flatMap((s) => s.agents).find((a) => a.id === "a1");
  check("an agent's sales are the paid ones only", kofi?.soldTotal === 1 && kofi.sales7d === 5 && kofi.stockLeft === 1, kofi);
  check("the latest vouchers come first, with a real date", page.body.vouchers?.[0]?.code === "NEW" && page.body.vouchers.every((x) => Math.abs(Date.parse(x.generatedAt) - now) < 10 * DAY), page.body.vouchers);

  // ---- messages ----
  let r = await sup("POST", "contacts", { audience: "holders", message: "Hello there", phones: [] });
  check("nobody chosen means nobody gets the text", r.status === 200 && r.body.sent + r.body.failed + r.body.skipped === 0, r);
  await sup("PATCH", `tenants/${ama.id}`, { name: "  Ama   Fibre " });
  check("a renamed business shows its new name in the contacts", (await sup("GET", "contacts")).body.holders.some((h) => h.business === "Ama Fibre") && JSON.stringify((await sup("GET", "contact-book")).body).includes("Ama Fibre"));

  // ---- one business ----
  r = await sup("POST", `tenants/${ama.id}/access`, { untilMs: 9e15 });
  check("a date that is not possible is refused", r.status === 400 && (await sup("GET", `tenants/${ama.id}`)).status === 200, r);
  check("free days can be given", (await sup("POST", `tenants/${ama.id}/access`, { days: 7 })).status === 200);
  check("a date can be set", (await sup("POST", `tenants/${ama.id}/access`, { untilMs: now + 40 * DAY })).status === 200);
  const log = (await one()).activity;
  check("the activity log names who did it, with a readable date", log.filter((e) => e.type === "access").length === 2 && log.filter((e) => e.type === "access").every((e) => e.text.startsWith("site@x.test") && !/\d{4}-\d\d-\d\dT/.test(e.text)) && log.some((e) => e.text.includes('renamed "Ama Net" to "Ama Fibre"')), log.map((e) => e.text));
  check("the super admin's own business cannot be suspended or deleted", (await sup("PATCH", `tenants/${mine.id}`, { status: "suspended" })).status === 400 && (await sup("DELETE", `tenants/${mine.id}`, { confirm: mine.name })).status === 400);
  await sup("PATCH", `tenants/${ama.id}`, { status: "suspended", reason: "test" });
  const since = (await one()).tenant.suspendedAt;
  await sleep(20);
  await sup("PATCH", `tenants/${ama.id}`, { status: "suspended" });
  const still = (await one()).tenant;
  check("suspending twice keeps the first date and reason", !!since && still.suspendedAt === since && still.suspendedReason === "test", still);
  await sup("PATCH", `tenants/${ama.id}`, { status: "active" });
  await sleep(1100);
  r = await sup("POST", `tenants/${ama.id}/reset-password`, {});
  check("a new owner password signs the owner out everywhere", r.status === 200 && (await call("GET", "/api/auth/me", undefined, own)).status === 401, r.status);
  const again = await call("POST", "/api/auth/login", { email: "ama@x.test", password: r.body.temporaryPassword });
  check("the owner gets in with the new password only", again.status === 200 && (await call("GET", "/api/auth/me", undefined, again.cookie)).status === 200 && (await call("POST", "/api/auth/login", { email: "ama@x.test", password: "ama-password-1" })).status === 401, again);
  check("the super admin's own password is not reset from there", (await sup("POST", `tenants/${mine.id}/reset-password`, {})).status === 400);

  // ---- notices and courses ----
  const note = (await sup("POST", "announcements", { action: "create", title: "Hi", message: "There", onDashboards: true, active: true })).body.announcement;
  await sup("POST", "announcements", { action: "toggle", id: note.id, active: false });
  r = await sup("POST", "announcements", { action: "update", id: note.id, title: "Hi 2", message: "There", onDashboards: true });
  check("editing a stopped notice leaves it stopped", r.body.announcement?.title === "Hi 2" && r.body.announcement.active === false, r.body);
  const course = (await sup("POST", "courses", { action: "create", title: "Course", price: 0 })).body.course;
  await sup("POST", "courses", { action: "toggle", id: course.id, published: false });
  r = await sup("POST", "courses", { action: "update", id: course.id, title: "Course 2", price: 0 });
  check("editing a hidden course leaves it hidden", r.body.course?.title === "Course 2" && r.body.course.published === false, r.body);
  check("a new course and notice are on at once", course.published === true && note.active === true);
} catch (e) {
  check("super admin test ran", false, String(e?.stack ?? e));
} finally {
  child.kill("SIGTERM");
  await sleep(500);
  fs.rmSync(data, { recursive: true, force: true });
}
console.log(`\n${pass} passed, ${failed} failed`);
if (failed) console.log(out.slice(-1500));
process.exit(failed ? 1 : 0);
