// Signing up with only an email or phone number: the link, the password, the details before vouchers.
// npx tsx scripts/signup-link-test.ts
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
process.env.HOTSPOTPRO_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hsp-signup-"));
process.env.HOTSPOTPRO_SITE_URL = "https://site.example.test";
for (const k of ["SUPABASE_URL", "RESEND_API_KEY", "HOTSPOTPRO_MAIL_FROM"]) delete process.env[k];
let passed = 0, failed = 0;
const check = (name: string, ok: boolean, more: unknown = "") => { ok ? (passed += 1) : (failed += 1); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || more === "" ? "" : `  (${JSON.stringify(more)?.slice(0, 300)})`}`); };
const mails: { to: string[]; text: string; subject: string }[] = [], texts: string[] = [];
let works = true;
const real = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input);
  if (url.startsWith("http://127.0.0.1")) return real(input, init);
  if (!works) return new Response("{}", { status: 500 });
  if (url.includes("resend")) { mails.push(JSON.parse(String(init?.body))); return new Response("{}"); }
  if (url.includes("arkesel")) { texts.push(String(init?.body)); return new Response(JSON.stringify({ status: "success", data: [{ recipient: "x", id: "1" }] })); }
  return new Response("{}", { status: 500 });
}) as typeof fetch;

(async () => {
  const store = await import("../src/server/store");
  const { createAccountWithBusiness } = await import("../src/server/auth");
  const { handleHttp } = await import("../src/http/adapter");
  const server = http.createServer((q, s) => void handleHttp(q, s));
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  let n = 0;
  const call = async (method: string, url: string, body?: unknown, cookie = "") => {
    n += 1;
    const r = await fetch(base + url, { method, headers: { "content-type": "application/json", "x-forwarded-for": `10.1.${n >> 8}.${n & 255}`, cookie }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, body: (await r.json().catch(() => ({}))) as Record<string, unknown>, cookie: r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ") };
  };
  const signup = (login: string, more: object = {}) => call("POST", "/api/auth/signup", { login, country: "Ghana", ...more });
  const tokenIn = (text: unknown) => String(text ?? "").match(/set-password\?t=([a-f0-9]+)/)?.[1] ?? "";
  const save = (token: string, password = "good-pass-1") => call("POST", "/api/auth/set-password", { token, password });

  check("the first account of a site is not made this way", (await signup("boss@x.test")).status === 409);
  const boss = createAccountWithBusiness({ email: "site@x.test", password: "site-pass-1", name: "Site", businessName: "Site", role: "superadmin" });

  // Nothing connected yet: the link is given straight away.
  const a = await signup("Ama@x.test", { next: "//evil.test" });
  check("without an email account, they go straight to choosing a password", a.status === 200 && !!tokenIn(a.body.link) && !mails.length, a);
  const ta = tokenIn(a.body.link);
  check("no account is opened before the password is saved", !store.findAccountByEmail("ama@x.test"));
  check("the link's secret is not kept as it is", !JSON.stringify(store.platformSettings()).includes(ta));
  const info = await call("GET", `/api/auth/set-password?t=${ta}`);
  check("the link opens and says who it is for", info.body.signup === true && info.body.email === "ama@x.test" && info.body.country === "Ghana", info);
  check("a short password is refused", (await save(ta, "short")).status === 400);
  const twice = await Promise.all([save(ta), save(ta)]);
  const okA = twice.find((r) => r.status === 200);
  check("pressing twice opens one account", twice.filter((r) => r.status === 200).length === 1 && store.listAccounts().filter((x) => x.email === "ama@x.test").length === 1, twice.map((r) => r.status));
  check("they are signed in, on this site only", okA?.body.redirect === "/dashboards" && (await call("GET", "/api/auth/me", undefined, okA?.cookie)).body.authenticated === true, okA);
  check("the link does not work again", (await call("GET", `/api/auth/set-password?t=${ta}`)).status === 404);
  check("they sign in with the email and password", (await call("POST", "/api/auth/login", { email: "ama@x.test", password: "good-pass-1" })).status === 200);
  check("the same email cannot sign up again", (await signup("ama@x.test")).status === 409);
  check("words, a bad email and a short number are refused", (await signup("kofi")).status === 400 && (await signup("a@b")).status === 400 && (await signup("024")).status === 400);

  // Phone, still without SMS.
  const p = await signup("0712 345 678", { country: "Kenya" });
  const okP = await save(tokenIn(p.body.link));
  const ke = store.findAccountByPhone("0712345678");
  check("a phone number alone opens an account, with its country code", okP.status === 200 && ke?.phone === "+254712345678" && !ke.email, ke);
  check("the business is named after it until they say", store.getTenant(ke!.tenantId)?.name === "+254712345678" && store.withTenant(ke!.tenantId, () => (store.getState("region")?.value as { country: string }).country) === "Kenya");
  check("they sign in with the number", (await call("POST", "/api/auth/login", { email: "0712345678", password: "good-pass-1" })).status === 200);

  // The details.
  const ck = okP.cookie, prof = async (c = ck) => (await call("GET", "/api/business/profile", undefined, c)).body;
  check("the details are asked for", (await prof()).completedAt === null);
  store.withTenant(ke!.tenantId, () => store.setState("routers", [{ id: "r1", name: "R", ip: "10.0.0.1" }], "server"));
  check("adding a router does not skip them", (await prof()).completedAt === null);
  const put = (b: object, c = ck) => call("PUT", "/api/business/profile", { name: "Wanjiru K", businessName: "Wanji Net", country: "Kenya", location: "Nakuru", ...b }, c);
  check("somebody else's email is refused", (await put({ email: "ama@x.test" })).status === 409);
  check("somebody else's phone is refused", (await put({ phone: "0712345678" }, okA?.cookie)).status === 409);
  const done = await put({ email: "wanjiru@x.test" });
  const now = store.findAccountByPhone("0712345678");
  check("saving them completes the account", typeof done.body.completedAt === "string" && now?.name === "Wanjiru K" && now.email === "wanjiru@x.test" && store.getTenant(now.tenantId)?.name === "Wanji Net", done);
  const old = createAccountWithBusiness({ email: "old@x.test", password: "old-pass-12", name: "Old", businessName: "Old Net", role: "admin" });
  store.withTenant(old.tenantId, () => store.setState("routers", [{ id: "r2" }], "server"));
  const oldIn = await call("POST", "/api/auth/login", { email: "old@x.test", password: "old-pass-12" });
  check("a business that already runs a router is not stopped", (await prof(oldIn.cookie)).completedAt === "existing");

  // Email connected.
  process.env.RESEND_API_KEY = "only-for-this-test"; process.env.HOTSPOTPRO_MAIL_FROM = "HotspotPro <no-reply@example.test>";
  const e = await signup("kojo@x.test", { next: "/installers?apply=1" });
  check("with email connected, the link is emailed and never shown", e.body.sent === "email" && !e.body.link && mails.length === 1 && mails[0]!.to[0] === "kojo@x.test" && mails[0]!.text.includes("https://site.example.test/set-password?t="), { e, mails });
  check("the old form cannot be used to skip the email", (await call("POST", "/api/auth/register", { name: "Skip It", email: "skip@x.test", password: "good-pass-1" })).status === 409);
  await signup("kojo@x.test"); await signup("kojo@x.test");
  check("only three emails in ten minutes", (await signup("kojo@x.test")).status === 429 && mails.length === 3, mails.length);
  const okE = await save(tokenIn(mails[0]!.text));
  check("the emailed link opens the account and goes on where they were", okE.status === 200 && okE.body.redirect === "/installers?apply=1", okE);
  check("their other links stop working", (await call("GET", `/api/auth/set-password?t=${tokenIn(mails[1]!.text)}`)).status === 404);
  check("a phone still goes straight on while SMS is not connected", !!(await signup("0241112223")).body.link);

  // SMS connected.
  store.withTenant(boss.tenantId, () => store.setState("smsSettings", { enabled: true, gateway: "arkesel", senderId: "HotspotPro", creds: { arkesel: { apiKey: "only-for-this-test" } } }, "server"));
  const s = await signup("0241112224");
  const words = decodeURIComponent(texts[0] ?? "");
  check("with SMS connected, the link is texted and never shown", s.body.sent === "SMS" && !s.body.link && !!tokenIn(words), { s, texts });
  const said = String((JSON.parse(texts[0] ?? "{}") as { message?: string }).message ?? "");
  check("the real text fits in one SMS", !said || said.replace("https://site.example.test", "https://hotspotpro.jomolin.com").length <= 160, said.length);
  check("the texted link opens the account", (await save(tokenIn(words))).status === 200 && !!store.findAccountByPhone("0241112224"));
  works = false;
  const bad = await signup("0241112225");
  check("when it cannot be sent, they are told and the link is not shown", bad.status === 502 && !bad.body.link, bad);
  works = true;
  const late = await signup("0241112226"); void late;
  store.setPlatformSettings({ signups: (store.platformSettings().signups ?? []).map((x) => ({ ...x, expires: Date.now() - 1 })) });
  check("an old link stops working", (await save(tokenIn(decodeURIComponent(texts.at(-1) ?? "")))).status === 404);
  store.setPlatformSettings({ signupOpen: false } as never);
  const closed = await signup("new@x.test");
  check("nobody signs up while sign-up is off", closed.status === 403, closed);
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.log("FAIL ", e); process.exit(1); });
