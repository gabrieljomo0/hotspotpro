// More time, data or a renewal reaches the phone: the voucher is good again and the router signs the phone in by itself.
// And a buyer gets the code by text even when the business has no SMS account.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
process.env.HOTSPOTPRO_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hsp-renew-"));
process.env.HOTSPOTPRO_RADIUS = "on";
delete process.env.SUPABASE_URL;
let passed = 0, failed = 0;
const check = (name: string, ok: boolean, detail: unknown = "") => { if (ok) passed += 1; else failed += 1; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  ${JSON.stringify(detail)}`}`); };
const texts: { sender: string; to: string }[] = [];
let smsDown = false;
globalThis.fetch = (async (u: unknown, init?: { body?: string }) => {
  if (!String(u).includes("arkesel") || smsDown) throw new Error("no network in tests");
  const b = JSON.parse(init?.body ?? "{}");
  texts.push({ sender: b.sender, to: b.recipients[0] });
  return new Response(JSON.stringify({ status: "success", data: [{ recipient: b.recipients[0] }] }), { status: 200 });
}) as typeof fetch;

(async () => {
  const s = await import("../src/server/store");
  const auth = await import("../src/server/auth");
  const { decide } = await import("../src/server/radius");
  const { findVoucher } = await import("../src/server/packages");
  const { mergeForWrite } = await import("../src/server/access");
  const buy = await import("../src/server/purchase");
  const act = await import("../src/routes/api/customers/action/route");
  const status = await import("../src/routes/api/portal/purchase/[ref]/route");
  const H = 3_600_000, now = Date.now(), MAC = "AA:BB:CC:00:00:01";
  const t = s.createTenant({ name: "Shop", ownerAccountId: "o" });
  const cookie = `${auth.SESSION_COOKIE}=${auth.createSessionToken({ email: "a@b.test", tid: t.id, sub: "o", role: "admin" } as Parameters<typeof auth.createSessionToken>[0])}`;
  await s.withTenant(t.id, async () => {
    const V = (code: string, x: Record<string, unknown>) => ({ code, password: null, packageName: "Day", status: "Used", delivery: "Printed", saleType: "Counter Sale", usedByCustomerId: null, redeemerPhone: null, agentId: "", batchId: null, generatedAt: "", generatedAtMs: now - 50 * H, usedAtMs: now - 26 * H, activatedAtMs: now - 26 * H, boundMac: MAC, firstRouterIp: "10.0.0.1", ...x });
    const P = (name: string, x: Record<string, unknown> = {}) => ({ id: name, name, price: "GH₵ 5", durationValue: 1, durationUnit: "Days", downloadMbps: 5, uploadMbps: 5, fupValue: null, fupUnit: "GB", status: "Active", ...x });
    s.setState("packages", [P("Day"), P("Both", { fupValue: 1, limitBy: "both" }), P("Data", { fupValue: 1, limitBy: "data" }), P("Online", { countFrom: "usage" })], "t");
    s.setState("routers", [{ ip: "10.0.0.1", name: "Cloudy", loginMode: "cloud", provisioningToken: "tokc" }, { ip: "10.0.0.2", name: "Local", loginMode: "local", provisioningToken: "tokl" }], "t");
    s.setState("vouchers", [
      V("ENDED", { expiresAtMs: now - 2 * H }), V("LIVE", { expiresAtMs: now + H, activatedAtMs: now - 23 * H }),
      V("BOTH", { packageName: "Both", expiresAtMs: now - 2 * H, bytesUsed: 1e9, status: "Expired" }), V("DATA", { packageName: "Data", bytesUsed: 1.2e9, status: "Expired" }),
      V("ONLINE", { packageName: "Online", secondsUsed: 86_500, status: "Expired" }), V("LOCAL", { expiresAtMs: now - H, firstRouterIp: "10.0.0.2" }),
      V("FRESH", { status: "Available", activatedAtMs: undefined, usedAtMs: undefined, boundMac: undefined }), V("GONE", { packageName: "Deleted", expiresAtMs: now - H }), V("HELD", { expiresAtMs: now + H, hold: "paused" }),
    ], "t");
    const does = async (code: string, action: string, x: Record<string, unknown> = {}) => {
      const r = await act.POST(new Request("http://x.test/", { method: "POST", headers: { "content-type": "application/json", cookie }, body: JSON.stringify({ code, action, ...x }) }));
      return { status: r.status, body: (await r.json()) as { letIn?: boolean; message?: string } };
    };
    const left = (code: string) => { const d = decide(findVoucher(code), () => true, MAC); return d.ok ? d : null; };
    const jobs = (tok: string) => s.jobsFor(tok).filter((j) => j.by === "server:let-in");
    const near = (a: number | undefined, b: number) => Math.abs((a ?? 0) - b) < 5;

    // --- ran out, then given 5 hours (what happened on a real router: it never came back)
    check("a voucher that ran out is refused", left("ENDED") === null);
    let r = await does("ENDED", "extend", { minutes: 300 });
    check("5 hours added: it is good for 5 hours from now", r.status === 200 && near(left("ENDED")?.seconds, 5 * 3600), left("ENDED"));
    const one = jobs("tokc")[0]?.script ?? "";
    check("the router is told to sign that phone in", r.body.letIn === true && one.includes(`/ip hotspot active login user="ENDED" password="ENDED" mac-address=${MAC}`) && one.includes("/ip hotspot host find where mac-address=" + MAC), one);
    check("a cloud router gets no copy of the voucher, and the login cookie stays", !one.includes("/ip hotspot user add") && !one.includes("cookie remove"), one);
    r = await does("LIVE", "extend", { minutes: 60 });
    check("an online one gets an hour more", near(left("LIVE")?.seconds, 2 * 3600), left("LIVE"));
    check("customers changed together share one command", jobs("tokc").length === 1 && jobs("tokc")[0].script.includes('user="LIVE"') && jobs("tokc")[0].script.includes('user="ENDED"'), jobs("tokc").length);
    check("every line is balanced", jobs("tokc")[0].script.split("\n").every((l) => (l.match(/[{]/g) ?? []).length === (l.match(/[}]/g) ?? []).length && (l.match(/\[/g) ?? []).length === (l.match(/\]/g) ?? []).length && (l.match(/"/g) ?? []).length % 2 === 0), one);

    // --- renew
    check("one with time left is not renewed by mistake", (await does("LIVE", "renew")).status === 400);
    check("more time alone is refused when the data is finished too", (await does("BOTH", "extend", { minutes: 60 })).status === 400);
    await does("BOTH", "renew");
    check("renew gives the time and the data again", near(left("BOTH")?.seconds, 86_400) && left("BOTH")?.bytesLeft === 1e9, left("BOTH"));
    await does("DATA", "renew");
    check("renew, data only", left("DATA")?.bytesLeft === 1e9, left("DATA"));
    await does("ONLINE", "renew");
    check("renew, time counted while online", near(left("ONLINE")?.seconds, 86_400), left("ONLINE"));
    check("not for one nobody used, nor a deleted package", (await does("FRESH", "renew")).status === 400 && (await does("GONE", "renew")).status === 400);
    r = await does("HELD", "extend", { minutes: 60 });
    check("a paused customer is not let in by more time", r.status === 200 && !r.body.letIn);
    check("resumed, they are let in", (await does("HELD", "resume")).body.letIn === true);
    await does("LOCAL", "renew");
    const local = jobs("tokl")[0]?.script ?? "";
    check("a router that keeps the vouchers gets the new limit first, then the sign-in", local.includes("limit-uptime=") && local.indexOf("limit-uptime=") < local.indexOf("active login") && !local.includes("cookie remove"), local);

    // --- a screen that still shows the old state
    const old = (s.getState("vouchers")!.value as { code: string }[]).map((v) => (v.code === "BOTH" ? { ...v, status: "Expired", extraSeconds: undefined, extraBytes: undefined, expiresAtMs: now - 2 * H } : v));
    const kept = (mergeForWrite({ sub: "o", role: "admin", tid: t.id } as never, "vouchers", old, s.getState("vouchers")!.value) as { code: string; status: string; expiresAtMs: number }[]).find((v) => v.code === "BOTH")!;
    check("an old open screen does not end it again", kept.status === "Used" && kept.expiresAtMs > now, kept);

    // --- bought online: the code goes out by text
    s.setState("paymentSettings", { gateway: "Sandbox", sandboxMode: true }, "t");
    const count = () => (s.getState("vouchers")!.value as unknown[]).length;
    const purchase = async () => { const p = await buy.createPurchase({ packageId: "Day", phone: "0241234567", buyerType: "self", origin: "https://x.test" }); if (!p.ok) throw new Error(p.message); return p.payment.id; };
    const sms = async (id: string) => { await new Promise((ok) => setTimeout(ok, 60)); return ((await (await status.GET(new Request("http://x.test/"), { params: Promise.resolve({ ref: id }) })).json()) as { sms?: string }).sms; };
    const n = count();
    let id = await purchase();
    check("no voucher before the money is confirmed", count() === n && (await sms(id)) === undefined);
    buy.markPaid(id); buy.markPaid(id);
    check("the voucher is made when it is, once", count() === n + 1);
    check("nobody can text it: the page says so", (await sms(id)) === "failed", await sms(id));
    const boss = s.createTenant({ name: "Platform", ownerAccountId: "boss" });
    s.saveAccount({ id: "boss", role: "superadmin", tenantId: boss.id, email: "boss@x.test", name: "B", passwordHash: "x", createdAt: new Date().toISOString() } as never);
    const account = (senderId: string) => ({ enabled: true, gateway: "arkesel", senderId, creds: { arkesel: { apiKey: "test" } } });
    s.withTenant(boss.id, () => s.setState("smsSettings", account("Platform"), "t"));
    id = await purchase(); buy.markPaid(id);
    check("a trial (sandbox) payment does not spend the platform's SMS", (await sms(id)) === "failed" && texts.length === 0, texts);
    const real = () => purchase().then((p) => { const r = s.getPayment(p)!; r.gateway = "paystack"; s.savePayment(r); return p; });
    id = await real(); buy.markPaid(id);
    check("the business has no SMS account: the platform's sends it", (await sms(id)) === "sent" && texts.length === 1 && texts[0].sender === "Platform" && texts[0].to === "233241234567", texts);
    s.setState("smsSettings", account("Shop"), "t");
    id = await purchase(); buy.markPaid(id);
    check("with its own account, only that one is used", (await sms(id)) === "sent" && texts.length === 2 && texts[1].sender === "Shop", texts);
    smsDown = true;
    id = await purchase(); buy.markPaid(id);
    check("SMS company down: shown as not sent", (await sms(id)) === "failed");
  });
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
