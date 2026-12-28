// Every SMS company: what is posted to it, and what counts as sent. No real text is sent: fetch is replaced.
// Run: npx tsx scripts/sms-gateways-test.ts
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.HOTSPOTPRO_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hotspotpro-sms-"));
process.env.HOTSPOTPRO_RADIUS = "off";
let passed = 0, failed = 0;
const check = (name: string, ok: boolean, detail: unknown = "") => { if (ok) passed += 1; else failed += 1; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  ${JSON.stringify(detail)?.slice(0, 400)}`}`); };

(async () => {
  let last = { url: "", headers: {} as Record<string, string>, body: "" }, calls = 0;
  let answer: [number, string] = [200, "{}"];
  globalThis.fetch = (async (u: unknown, init?: { headers?: Record<string, string>; body?: unknown }) => {
    calls += 1;
    last = { url: String(u), headers: init?.headers ?? {}, body: String(init?.body ?? "") };
    return new Response(answer[1], { status: answer[0] });
  }) as typeof fetch;
  const sms = await import("../src/server/sms");
  const st = await import("../src/server/store");
  const t = st.listTenants()[0] ?? st.createTenant?.("T");
  const set = (gateway: string, senderId = "MyShop", creds: Record<string, string> = { username: "me", apiKey: "KEY", apiSecret: "SEC" }) => st.withTenant(t!.id, () => st.setState("smsSettings", { enabled: true, gateway, senderId, creds: { [gateway]: creds } }, "t"));
  const send = (to: string) => st.withTenant(t!.id, () => sms.sendSms(to, "Hello & bye"));
  const ready = () => st.withTenant(t!.id, () => sms.smsReady());
  const json = () => JSON.parse(last.body) as Record<string, unknown>;
  const form = () => Object.fromEntries(new URLSearchParams(last.body));

  type Case = { id: string; to: string; good: string; bad: [number, string, string]; sent: () => boolean };
  const cases: Case[] = [
    { id: "bulkclix", to: "+233244000111", good: '{"message":"Request Sent","data":{"campaignId":"x"}}', bad: [422, '{"message":"Invalid Sender ID"}', "Invalid Sender ID"], sent: () => last.url === "https://api.bulkclix.com/api/v1/sms-api/send" && last.headers["x-api-key"] === "KEY" && json().sender_id === "MyShop" && String(json().recipients) === "233244000111" },
    { id: "bulksmsnigeria", to: "+2348030000111", good: '{"status":"success","code":"BSNG-0000"}', bad: [200, '{"status":"error","error":{"message":"No credit"}}', "No credit"], sent: () => last.headers.Authorization === "Bearer KEY" && json().from === "MyShop" && json().to === "2348030000111" && json().body === "Hello & bye" },
    { id: "intouch", to: "+250780000111", good: '{"success":true,"details":[{"status":"P"}]}', bad: [400, '{"success":false,"response":"Bad sender"}', "Bad sender"], sent: () => last.headers.Authorization === `Basic ${Buffer.from("me:SEC").toString("base64")}` && form().recipients === "+250780000111" && form().message === "Hello & bye" },
    { id: "keccel", to: "+243810000111", good: '{"status":"SENT","messageID":"1"}', bad: [200, '{"status":"Rejected","description":"Bad token"}', "Bad token"], sent: () => json().token === "KEY" && json().to === "243810000111" && json().from === "MyShop" },
    { id: "ugsms", to: "+256772000111", good: '{"success":true}', bad: [402, '{"success":false,"message":"Low balance"}', "Low balance"], sent: () => last.headers["X-API-Key"] === "KEY" && json().numbers === "+256772000111" && json().sender_id === "MyShop" },
    { id: "pandora", to: "+256772000111", good: '{"success":true}', bad: [200, '{"success":false,"error_message":"Wrong password"}', "Wrong password"], sent: () => form().number === "0772000111" && form().username === "me" && form().password === "SEC" && form().sender === "MyShop" },
    { id: "julysms", to: "+256772000111", good: '{"success":true,"details":[{"phone":"256","status":"sent"}]}', bad: [200, '{"success":true,"details":[{"status":"failed","error":"Blocked"}]}', "Blocked"], sent: () => last.headers["Client-ID"] === "me" && last.headers["Client-Secret"] === "SEC" && json().phone === "256772000111" },
  ];
  for (const c of cases) {
    set(c.id);
    answer = [200, c.good];
    const ok = await send(c.to);
    check(`${c.id}: posted as the company asks, and counted as sent`, ready() && ok.ok && c.sent(), [ok, last]);
    answer = [c.bad[0], c.bad[1]];
    const no = await send(c.to);
    check(`${c.id}: a refusal is "failed" with the company's own words`, !no.ok && no.detail.includes(c.bad[2]), no);
    answer = [200, "<html>down</html>"];
    check(`${c.id}: a page that is no answer is not "sent"`, !(await send(c.to)).ok);
    check(`${c.id}: the key is never in the log`, !st.withTenant(t!.id, () => JSON.stringify(st.listSms())).match(/KEY|SEC/));
    set(c.id, "MyShop", {});
    const before = calls;
    check(`${c.id}: without keys nothing is sent`, !ready() && !(await send(c.to)).ok && calls === before);
  }
  set("pandora");
  let before = calls;
  check("pandora: a number outside Uganda is not sent", !(await send("+233244000111")).ok && calls === before);
  set("bulkclix", "");
  before = calls;
  check("bulkclix: without its sender ID nothing is sent", !ready() && !(await send("+233244000111")).ok && calls === before);
  set("ugsms", ""); answer = [200, '{"success":true}']; await send("+256772000111");
  check("ugsms: no sender name is left out", !("sender_id" in json()));
  for (const id of ["mambo", "constructor", "__proto__"]) { set(id); check(`an unknown company (${id}) is refused`, !ready() && !(await send("+233244000111")).ok); }
  for (const id of ["arkesel", "hubtel", "africastalking"]) { set(id); check(`${id} is still ready`, ready()); }
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
