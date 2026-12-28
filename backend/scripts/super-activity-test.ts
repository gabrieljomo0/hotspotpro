// Super admin -> Activity: what businesses, agents and the super admin do, in one list and each under their own group.
// Run: npx tsx scripts/super-activity-test.ts
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";

process.env.HOTSPOTPRO_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hotspotpro-superactivity-"));
process.env.HOTSPOTPRO_RADIUS = "off";
process.env.HOTSPOTPRO_SESSION_SECRET ||= "test-secret-test-secret-test-secret";
let passed = 0, failed = 0;
const check = (name: string, ok: boolean, detail: unknown = "") => { if (ok) passed += 1; else failed += 1; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  ${JSON.stringify(detail).slice(0, 600)}`}`); };
type Entry = { group: string; text: string; who: string; business: string | null; type: string };

(async () => {
  const st = await import("../src/server/store");
  const { hashPassword } = await import("../src/server/auth");
  const { handleHttp } = await import("../src/http/adapter");
  const server = http.createServer((q, r) => void handleHttp(q, r));
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  let ip = 0;
  const send = async (method: string, p: string, body?: unknown, cookie = "") => {
    const r = await fetch(base + p, { method, headers: { "content-type": "application/json", "x-forwarded-for": `10.1.0.${(ip += 1)}`, cookie }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: r.status, cookie: r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; "), data: (await r.json().catch(() => ({}))) as Record<string, unknown> };
  };
  const join = (email: string, name: string, businessName: string) => send("POST", "/api/auth/register", { name, businessName, email, password: "a-good-password" });
  const boss = (await join("boss@x.test", "Boss", "Platform")).cookie;
  const ama = (await join("ama@x.test", "Ama Owner", "Ama Net")).cookie;
  await join("kofi@x.test", "Kofi Owner", "Kofi Net");
  const amaId = st.findAccountByEmail("ama@x.test")!.tenantId;
  const all = async (query = "") => (await send("GET", `/api/super/activity?view=all&limit=500${query}`, undefined, boss)).data as unknown as { entries: Entry[]; total: number; counts: Record<string, number> };
  const has = (rows: Entry[], group: string, text: string, who?: string) => rows.some((e) => e.group === group && e.text.includes(text) && (!who || e.who === who));
  const line = (message: string, category = "Package", ms = Date.now()) => ({ id: `log-${ms}-${Math.random().toString(36).slice(2, 7)}`, timestamp: "28 Dec 2026, 10:00", category, message });

  // The owner's own dashboard, and an agent's.
  await send("PUT", "/api/state/agents", { value: [{ id: "a1", name: "Yaw Agent", email: "yaw@x.test", password: hashPassword("agent-password"), status: "Active", portalAccessEnabled: true, portalLoginEnabled: true }] }, ama);
  const first = line('Created package "Daily".');
  await send("PUT", "/api/state/activityLog", { value: [first] }, ama);
  const yaw = await send("POST", "/api/auth/login", { email: "yaw@x.test", password: "agent-password" });
  check("the agent can sign in", yaw.status === 200, yaw);
  st.withTenant(amaId, () => st.setState("activityLog", [{ ...line("Sold voucher ABC.", "Voucher"), by: "agent:a1" }, { ...line("Voucher ABC logged in successfully (Daily).", "Voucher"), by: "system" }, ...(st.getState("activityLog")!.value as unknown[])], "test"));
  const { recordAgentActivity } = await import("../src/server/agentActivity");
  st.withTenant(amaId, () => { recordAgentActivity("a1", "Vouchers", "Marked 1 voucher as sold (Daily × 1)"); recordAgentActivity("a1", "Support tickets", "Support tickets: 1 added"); });
  let r = await all();
  check("what a business does shows under Businesses, with who and which business", r.entries.some((e) => e.group === "business" && e.text.includes('"Daily"') && e.who === "Ama Owner" && e.business === "Ama Net"), r.entries);
  check("what an agent does shows under Agents, by name", has(r.entries, "agent", "Sold voucher ABC", "Yaw Agent") && has(r.entries, "agent", "Support tickets: 1 added", "Yaw Agent"), r.entries);
  check("the agent's sign-in is there once", r.entries.filter((e) => e.group === "agent" && /signed in/i.test(e.text)).length === 1, r.entries.filter((e) => /signed in/i.test(e.text)));
  check("the same sale noted twice is one line", !has(r.entries, "agent", "Marked 1 voucher"));
  check("a customer's login is not put on the business", has(r.entries, "other", "logged in successfully", "Customer"));

  // The super admin, also inside a business.
  await send("POST", "/api/super/view", { tenantId: amaId }, boss).then(async (v) => {
    const inside = `${boss}; ${v.cookie}`;
    const now = (await send("GET", "/api/state/activityLog", undefined, inside)).data.value as unknown[];
    await send("PUT", "/api/state/activityLog", { value: [line("Changed the price of Daily."), ...now] }, inside);
  });
  await send("PUT", "/api/super/settings", { signupAlerts: true }, boss);
  await send("PATCH", "/api/super/settings", { signupAlerts: true }, boss);
  r = await all();
  check("opening a business is under Super admin", has(r.entries, "super", 'opened "Ama Net"', "Super admin"), r.entries);
  check("what the super admin changes inside a business is theirs, not the owner's", has(r.entries, "super", "Changed the price of Daily") && has(r.entries, "business", '"Daily"', "Ama Owner"), r.entries.slice(0, 8));
  check("super admin settings are there", has(r.entries, "super", "sign-up alerts"), r.entries.slice(0, 8));

  // Saving the whole list again (a screen that does not know who did what) keeps every name.
  const seen = ((await send("GET", "/api/state/activityLog", undefined, ama)).data.value as Record<string, unknown>[]).map(({ by: _by, ...rest }) => rest);
  await send("PUT", "/api/state/activityLog", { value: seen }, ama);
  r = await all();
  check("an owner's save does not take over what others did", has(r.entries, "super", "Changed the price") && has(r.entries, "agent", "Sold voucher ABC") && has(r.entries, "other", "logged in successfully"), r.entries.slice(0, 10));

  // Things the dashboard never wrote down.
  await send("POST", "/api/support", { subject: "Help", text: "a private question" }, ama);
  await send("POST", "/api/auth/logout", {}, yaw.cookie);
  r = await all();
  check("asking for help is noted, without the words", has(r.entries, "business", "Asked HotspotPro for help", "Ama Owner") && !JSON.stringify(r).includes("private question"), r.entries.slice(0, 5));
  check("an agent signing out is noted", has(r.entries, "agent", "Signed out", "Yaw Agent"), r.entries.slice(0, 5));

  // Groups, business, search and dates.
  const only = await all("&group=agent");
  check("one group at a time, with the counts of all", only.entries.length > 0 && only.entries.every((e) => e.group === "agent") && only.total === only.counts.agent && only.counts.all === only.counts.business + only.counts.agent + only.counts.super + only.counts.other, only.counts);
  const one = await all(`&tenant=${amaId}`);
  check("one business at a time", one.entries.length > 0 && one.entries.every((e) => e.business === "Ama Net"), one.entries);
  const found = await all("&q=yaw");
  check("search finds a person", found.total > 0 && found.entries.every((e) => JSON.stringify(e).toLowerCase().includes("yaw")), found.entries);
  check("dates limit the list", (await all(`&to=${Date.now() - 3600_000}`)).total === 0);

  await send("PUT", "/api/state/activityLog", { value: [] }, ama);
  check("clearing the log is itself noted", has((await all()).entries, "business", "Cleared the activity log", "Ama Owner"));
  check("a business owner cannot read it", (await send("GET", "/api/super/activity?view=all", undefined, ama)).status === 403);

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
