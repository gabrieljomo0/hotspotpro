// Agents and system users who forgot their password.  npx tsx scripts/member-reset-test.ts
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
process.env.HOTSPOTPRO_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hsp-member-"));
process.env.RESEND_API_KEY = "only-for-this-test";
process.env.HOTSPOTPRO_MAIL_FROM = "HotspotPro <no-reply@example.test>";
process.env.HOTSPOTPRO_SITE_URL = "https://site.example.test";
delete process.env.SUPABASE_URL;
let passed = 0, failed = 0;
const check = (name: string, ok: boolean, more: unknown = "") => { ok ? (passed += 1) : (failed += 1); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || more === "" ? "" : `  (${JSON.stringify(more).slice(0, 300)})`}`); };
const mails: { to: string[]; text: string }[] = [];
let mailWorks = true;
const real = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  if (String(input).startsWith("http://127.0.0.1")) return real(input, init);
  if (String(input).includes("resend") && mailWorks) { mails.push(JSON.parse(String(init?.body))); return new Response("{}"); }
  return new Response("{}", { status: 500 });
}) as typeof fetch;

(async () => {
  const store = await import("../src/server/store");
  const { createAccountWithBusiness, hashPassword } = await import("../src/server/auth");
  const { memberToken, findMembers, memberByToken } = await import("../src/server/memberReset");
  const { handleHttp } = await import("../src/http/adapter");
  createAccountWithBusiness({ email: "site@x.test", password: "site-pass-1", name: "Site", businessName: "Site", role: "superadmin" });
  const owner = createAccountWithBusiness({ email: "yaw@x.test", password: "owner-pass-1", name: "Yaw", businessName: "Yaw Net", role: "admin" });
  const tid = owner.tenantId!;
  const agent = (id: string, more: object) => ({ id, name: `Agent ${id}`, email: `${id}@x.test`, phone: "", password: hashPassword("old-pass-1"), status: "Active", portalAccessEnabled: true, permissions: {}, ...more });
  store.withTenant(tid, () => {
    store.setState("agents", [agent("ama", { phone: "0241234567" }), agent("kofi", { permissions: { "settings.changePassword": "Denied" } }), agent("gone", { status: "Suspended" })], "server");
    store.setState("systemUsers", [{ id: "s1", name: "Efua", email: "efua@x.test", role: "Customer Support", status: "Active", password: hashPassword("old-pass-1") }], "server");
  });
  const server = http.createServer((q, s) => void handleHttp(q, s));
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const call = async (method: string, url: string, body?: unknown, cookie = "") => { const r = await fetch(base + url, { method, headers: { "content-type": "application/json", cookie }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, body: (await r.json().catch(() => ({}))) as Record<string, unknown>, cookie: r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ") }; };
  const settle = () => new Promise((r) => setTimeout(r, 150));
  const bell = () => store.withTenant(tid, () => (store.getState("alertEvents")?.value as { message: string }[] | undefined) ?? []);
  const login = (email: string, password: string) => call("POST", "/api/auth/login", { email, password });
  const tokenIn = (text = "") => decodeURIComponent(text.match(/t=([^&\s]+)/)?.[1] ?? "");

  const old = await login("ama@x.test", "old-pass-1");
  const me = async (cookie: string) => (await call("GET", "/api/auth/me", undefined, cookie)).body.authenticated === true;
  check("the agent is signed in with the old password", old.status === 200 && (await me(old.cookie)));
  const known = await call("POST", "/api/auth/forgot", { login: "Ama@x.test" }), unknown = await call("POST", "/api/auth/forgot", { login: "nobody@x.test" });
  await settle();
  check("the answer is the same for a name nobody has", known.status === 200 && JSON.stringify(known.body) === JSON.stringify(unknown.body));
  check("one email went to the agent, with a link", mails.length === 1 && mails[0]!.to[0] === "ama@x.test" && mails[0]!.text.includes("https://site.example.test/set-password?t="), mails);
  const token = tokenIn(mails[0]?.text);
  const info = await call("GET", `/api/auth/set-password?t=${encodeURIComponent(token)}`);
  check("the link opens with the business's name", info.status === 200 && info.body.businessName === "Yaw Net" && info.body.member === true, info);
  check("a changed link is refused", (await call("GET", `/api/auth/set-password?t=${encodeURIComponent(token.slice(0, -3) + "abc")}`)).status === 404);
  check("a short password is refused", (await call("POST", "/api/auth/set-password", { token, password: "short" })).status === 400);
  await new Promise((r) => setTimeout(r, 1100));
  const twice = await Promise.all([1, 2].map(() => call("POST", "/api/auth/set-password", { token, password: "brand-new-1" })));
  check("the new password is saved, once", twice.filter((r) => r.status === 200).length === 1, twice.map((r) => r.status));
  check("the link does not work again", (await call("GET", `/api/auth/set-password?t=${encodeURIComponent(token)}`)).status === 404);
  check("the old password stops, the new one works", (await login("ama@x.test", "old-pass-1")).status === 401 && (await login("ama@x.test", "brand-new-1")).status === 200);
  check("the old sign-in is ended", !(await me(old.cookie)));

  const kofi = findMembers("kofi@x.test")[0]!;
  check("the link ends after an hour", !!memberByToken(memberToken(kofi)) && !memberByToken(memberToken(kofi), Date.now() + 61 * 60_000));
  mails.length = 0;
  await call("POST", "/api/auth/forgot", { agentId: "kofi" }); await settle();
  check("an agent who may not change their password: the owner's bell rings, no link", mails.length === 0 && bell().filter((e) => e.message.includes("Agent kofi")).length === 1, bell());
  await call("POST", "/api/auth/forgot", { login: "kofi@x.test" }); await settle();
  check("asking again does not ring again", bell().length === 1);
  await call("POST", "/api/auth/forgot", { login: "gone@x.test" }); await settle();
  check("a suspended agent gets nothing", mails.length === 0 && bell().length === 1);
  mailWorks = false;
  await call("POST", "/api/auth/forgot", { login: "024 123 4567" }); await settle();
  check("when nothing can be sent, the owner is told", bell().length === 2 && bell()[0]!.message.includes("Agent ama"), bell());
  mailWorks = true;

  const staff = await login("efua@x.test", "old-pass-1");
  await call("POST", "/api/auth/forgot", { login: "efua@x.test" }); await settle();
  await new Promise((r) => setTimeout(r, 1100));
  const done = await call("POST", "/api/auth/set-password", { token: tokenIn(mails[0]?.text), password: "brand-new-2" });
  check("a system user can too, and is signed out elsewhere", staff.status === 200 && done.status === 200 && !(await me(staff.cookie)) && (await login("efua@x.test", "brand-new-2")).status === 200, done);
  mails.length = 0;
  await call("POST", "/api/auth/forgot", { login: "yaw@x.test" }); await settle();
  check("the owner's own link still works as before", mails.length === 1 && (await call("GET", `/api/auth/set-password?t=${tokenIn(mails[0]?.text)}`)).status === 200);
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
