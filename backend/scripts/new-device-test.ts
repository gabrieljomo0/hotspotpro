// An email when somebody signs in on a phone or computer not seen before.  npx tsx scripts/new-device-test.ts
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
process.env.HOTSPOTPRO_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hsp-device-"));
process.env.HOTSPOTPRO_SITE_URL = "https://site.example.test";
for (const k of ["SUPABASE_URL", "RESEND_API_KEY", "HOTSPOTPRO_MAIL_FROM"]) delete process.env[k];
let passed = 0, failed = 0;
const check = (name: string, ok: boolean, more: unknown = "") => { ok ? (passed += 1) : (failed += 1); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || more === "" ? "" : `  (${JSON.stringify(more)?.slice(0, 400)})`}`); };
const mails: { to: string[]; text: string; subject: string }[] = [];
let mode: "ok" | "down" = "ok";
const real = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input);
  if (url.startsWith("http://127.0.0.1")) return real(input, init);
  if (mode === "down") throw new Error("no internet");
  if (url.includes("resend")) { mails.push(JSON.parse(String(init?.body))); return new Response("{}"); }
  return new Response("{}", { status: 500 });
}) as typeof fetch;

(async () => {
  const store = await import("../src/server/store");
  const { createAccountWithBusiness, hashPassword } = await import("../src/server/auth");
  const { handleHttp } = await import("../src/http/adapter");
  const server = http.createServer((q, s) => void handleHttp(q, s));
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  let n = 0;
  const call = async (method: string, url: string, body?: unknown, cookie = "") => {
    n += 1;
    const r = await fetch(base + url, { method, headers: { "content-type": "application/json", "x-forwarded-for": `10.1.${n >> 8}.${n & 255}`, "user-agent": "Mozilla/5.0 (Linux; Android 14) Chrome/130.0 Mobile Safari/537.36", cookie }, body: body ? JSON.stringify(body) : undefined });
    const cookies = r.headers.getSetCookie().map((c) => c.split(";")[0]!);
    await new Promise((ok) => setTimeout(ok, 30)); // the email goes out after the answer
    return { status: r.status, body: (await r.json().catch(() => ({}))) as Record<string, unknown>, device: cookies.find((c) => c.startsWith("hp_device=")) ?? "", all: cookies.join("; ") };
  };
  const signIn = (email: string, password: string, cookie = "") => call("POST", "/api/auth/login", { email, password }, cookie);

  createAccountWithBusiness({ email: "site@x.test", password: "site-pass-1", name: "Site", businessName: "Site", role: "superadmin" });
  const owner = createAccountWithBusiness({ email: "yaw@x.test", password: "owner-pass-1", name: "Yaw evil.com/x", businessName: "Yaw Net", role: "admin" });
  store.withTenant(owner.tenantId, () => {
    store.setState("systemUsers", [{ id: "s1", name: "Efua", email: "efua@x.test", role: "Customer Support", status: "Active", password: hashPassword("staff-pass-1") }], "server");
    store.setState("agents", [{ id: "a1", name: "Kojo", email: "kojo@x.test", status: "Active", password: hashPassword("agent-pass-1") }], "server");
  });

  const off1 = await signIn("yaw@x.test", "owner-pass-1");
  const off2 = await signIn("yaw@x.test", "owner-pass-1");
  check("without an email account nothing is sent, and signing in works", off1.status === 200 && off2.status === 200 && !mails.length);
  process.env.RESEND_API_KEY = "only-for-this-test"; process.env.HOTSPOTPRO_MAIL_FROM = "HotspotPro <no-reply@example.test>";

  check("a browser they used before: no email", (await signIn("yaw@x.test", "owner-pass-1", off1.device)).status === 200 && !mails.length, mails);
  const fresh = await signIn("yaw@x.test", "owner-pass-1");
  const m = mails[0];
  check("a new browser: one email to the owner", mails.length === 1 && m?.to[0] === "yaw@x.test" && /New sign-in/.test(m.subject), mails);
  check("it says the device, the time and what to do", !!m && m.text.includes("Android phone (Chrome on Android)") && /Time: \d\d \w+ \d{4}/.test(m.text) && m.text.includes("https://site.example.test/login"), m);
  check("a name cannot put a web address in it", !m?.text.includes("evil.com") && !!m?.text.startsWith("Hello Yaw,"), m?.text);
  await signIn("yaw@x.test", "owner-pass-1", fresh.device);
  check("the same browser again: no second email", mails.length === 1);
  check("a wrong password sends nothing", (await signIn("yaw@x.test", "wrong-pass")).status === 401 && mails.length === 1);

  for (const [who, pass] of [["efua@x.test", "staff-pass-1"], ["kojo@x.test", "agent-pass-1"], ["site@x.test", "site-pass-1"]] as const) {
    const from = mails.length, first = await signIn(who, pass);
    check(`${who}: the first browser is only remembered`, first.status === 200 && !!first.device && mails.length === from, mails.slice(from));
    await signIn(who, pass, first.device);
    await signIn(who, pass);
    check(`${who}: a new one is emailed, once`, mails.length === from + 1 && mails.at(-1)?.to[0] === who, mails.slice(from));
  }

  const link = await call("POST", "/api/auth/signup", { login: "new@x.test", country: "Ghana" });
  const token = String(mails.at(-1)?.text.match(/t=([a-f0-9]+)/)?.[1]);
  const made = await call("POST", "/api/auth/set-password", { token, password: "new-pass-123" });
  const after = mails.length;
  await signIn("new@x.test", "new-pass-123", made.device);
  check("signing up counts as their first browser", link.status === 200 && made.status === 200 && !!made.device && mails.length === after, mails.slice(after));
  await signIn("new@x.test", "new-pass-123");
  check("and another one after that is emailed", mails.length === after + 1 && /New sign-in/.test(mails.at(-1)!.subject));

  const before = mails.length;
  for (let i = 0; i < 8; i += 1) await signIn("new@x.test", "new-pass-123");
  check("at most five a day for one person", mails.length === before + 4, mails.length - before);
  mode = "down";
  check("no internet for the email: signing in still works", (await signIn("efua@x.test", "staff-pass-1")).status === 200);
  mode = "ok";

  const kept = JSON.stringify(store.getTenant(owner.tenantId)?.signInDevices ?? {});
  check("the browser ids are not kept as they are", kept.length > 20 && !kept.includes(off1.device.split("=")[1]!) && !kept.includes("dev-"));
  const seq = () => store.withTenant(owner.tenantId, () => store.getAllState().seq), was = seq();
  await signIn("yaw@x.test", "owner-pass-1");
  check("a sign-in does not wake the open dashboards of the business", seq() === was, [was, seq()]);
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.log("FAIL ", e); process.exit(1); });
