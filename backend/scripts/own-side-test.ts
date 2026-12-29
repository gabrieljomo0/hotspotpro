// What belongs to an agent and what to the business; joined vouchers and renewals in the revenue; the login page's
// name; and data after a voucher ended. No real payment, text or router.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
process.env.HOTSPOTPRO_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hsp-own-"));
delete process.env.SUPABASE_URL;
let passed = 0, failed = 0;
const check = (name: string, ok: boolean, detail: unknown = "") => { if (ok) passed += 1; else failed += 1; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  ${String(JSON.stringify(detail)).slice(0, 900)}`}`); };
type Row = Record<string, any>;

(async () => {
  const s = await import("../src/server/store");
  const auth = await import("../src/server/auth");
  const staff = await import("../src/server/staff");
  const { mergeForWrite } = await import("../src/server/access");
  const { findVoucher, list } = await import("../src/server/packages");
  const { isSale } = await import("../src/server/saleRecords");
  const { joinVouchers: _j } = await import("../src/server/voucherJoin"); void _j;
  const ros = await import("../src/server/routeros");
  const names = await import("../src/server/loginName");
  const { usedUpReleaseScript } = await import("../src/server/hotspotLogout");
  const signal = await import("../src/server/wifiSignal");
  const login = await import("../src/routes/api/portal/voucher/route");
  const opened = await import("../src/routes/api/portal/opened/route");
  const cust = await import("../src/routes/api/customers/action/route");
  const act = await import("../src/routes/api/vouchers/action/route");
  const usage = await import("../src/routes/api/reports/voucher-usage/route");
  const H = 3_600_000, now = Date.now(), RT = "tokentokentoken1", IP = "10.0.0.1";
  const mac = (n: number) => `AA:BB:CC:00:00:0${n}`;

  // --- the login page's name
  const safe = (n: string) => names.safeLoginName(n);
  check("a website name becomes one nobody can own", safe("new.com") === "new.wifi" && safe("shop.com.gh") === "shop.wifi" && safe("my.app") === "my.wifi" && safe("abc.gh") === "abc.wifi", [safe("new.com"), safe("shop.com.gh"), safe("my.app")]);
  check("other names stay as typed", safe("login.shop") === "login.shop" && safe("wifi.mybusiness.com") === "wifi.mybusiness.com" && safe("new.wifi") === "new.wifi" && safe("hotspot") === "hotspot" && safe("") === "");
  const dns = String(([] as unknown[]).concat(ros.dnsNameApplyLines("new-site", "new.com") as never).join("\n"));
  check("the router answers to both names, and keeps them while nothing changed", dns.includes('dns-name="new.wifi"') || dns.includes("dns-name=new.wifi") ? dns.includes('{"new.wifi";"new.com"}') && !dns.includes('remove [find where comment="HotspotPro login"];') : false, dns);
  const quotes = dns.split("\n").every((l) => (l.match(/(?<!\\)"/g) ?? []).length % 2 === 0 && (l.match(/\{/g) ?? []).length === (l.match(/\}/g) ?? []).length && (l.match(/\[/g) ?? []).length === (l.match(/\]/g) ?? []).length);
  check("the router command is well formed", quotes, dns);
  const rel = usedUpReleaseScript("ONE", mac(1));
  check("a finished voucher: the router forgets the phone, before it lets its connections go", rel.includes(`/ip hotspot host remove [find where mac-address=${mac(1)}]`) && rel.indexOf("cookie") < rel.indexOf("host remove"), rel);

  const t = s.createTenant({ name: "Shop", ownerAccountId: "o" });
  const cookieFor = (x: Row) => `${auth.SESSION_COOKIE}=${auth.createSessionToken({ tid: t.id, ...x } as never)}`;
  const owner = cookieFor({ email: "a@b.test", sub: "o", role: "admin" });
  await s.withTenant(t.id, async () => {
    const agent = (id: string, x: Row = {}) => ({ id, name: id, email: `${id}@b.test`, role: "Agent", status: "Active", routerIp: IP, walletBalance: 0, permissions: { "voucher.generate": "Allowed", "users.view": "Allowed" }, ...x });
    s.setState("agents", [agent("agent-owner-default", { isDefault: true }), agent("ag-1"), agent("ag-2"), agent("boss", { permissions: { "sales.viewTeam": "Allowed" } })], "t");
    s.setState("packages", [{ id: "p", name: "Hour", price: "5", durationValue: 1, durationUnit: "Hours", downloadMbps: 5, uploadMbps: 5, fupValue: null, fupUnit: "GB", status: "Active", limitBy: "days" }], "t");
    s.setState("routers", [{ ip: IP, name: "R", loginMode: "cloud", provisioningToken: RT, status: "Online", liveUsers: ["OWN", "ONE", "PUSHED"] }], "t");
    const B = (id: string, x: Row = {}) => ({ id, reference: id, packageName: "Hour", price: "5", count: 1, routerIps: [IP], assignedAgentIds: [], agentId: "agent-owner-default", codes: [], ...x });
    s.setState("voucherBatches", [B("b-own"), B("b-push", { assignedAgentIds: ["ag-1"] }), B("b-a1", { agentId: "ag-1" }), B("b-a2", { agentId: "ag-2" })], "t");
    const V = (code: string, batchId: string | null, agentId: string, x: Row = {}) => ({ code, password: null, packageName: "Hour", status: "Used", delivery: "Printed", saleType: "Counter Sale", usedByCustomerId: null, redeemerPhone: null, agentId, batchId, generatedAt: "", generatedAtMs: now - H, usedAtMs: now - H / 2, activatedAtMs: now - H / 2, expiresAtMs: now + H / 2, soldPrice: 5, ...x });
    const N = (code: string, x: Row = {}) => V(code, "b-own", "agent-owner-default", { status: "Available", saleType: "Unassigned", usedAtMs: undefined, activatedAtMs: undefined, expiresAtMs: undefined, soldPrice: undefined, ...x });
    s.setState("vouchers", [V("OWN", "b-own", "agent-owner-default", { boundMac: mac(2) }), V("PUSHED", "b-push", "agent-owner-default"), V("ONE", "b-a1", "ag-1", { boundMac: mac(1) }), V("TWO", "b-a2", "ag-2"), N("add1"), N("free1"), V("ENDED", "b-own", "agent-owner-default", { expiresAtMs: now - 1000, boundMac: mac(3) }), V("AGEND", "b-a1", "ag-1", { expiresAtMs: now - 1000, boundMac: mac(4) })], "t");
    s.setState("activeUsers", ["OWN", "PUSHED", "ONE", "TWO"].map((u) => ({ id: u, voucherUsername: u, status: "Active", routerIp: IP })), "t");

    // --- agent and business apart
    const session = (id: string) => ({ email: `${id}@b.test`, sub: id, role: "agent", tid: t.id }) as never;
    const sees = (id: string, key: string, field = "code") => {
      const scope = staff.agentScope(session(id));
      return ((staff as unknown as { filterByScope: (s: unknown, k: string, v: unknown) => Row[] }).filterByScope(scope, key, s.getState(key)?.value) ?? []).map((r) => r[field]).sort().join();
    };
    check("an agent sees the vouchers they made and those pushed to them, no others", sees("ag-1", "vouchers") === "AGEND,ONE,PUSHED", sees("ag-1", "vouchers"));
    check("another agent on the same router sees only their own", sees("ag-2", "vouchers") === "TWO", sees("ag-2", "vouchers"));
    check("batches the same way", sees("ag-1", "voucherBatches", "id") === "b-a1,b-push" && sees("ag-2", "voucherBatches", "id") === "b-a2", sees("ag-1", "voucherBatches", "id"));
    check("their customers only, not the business's", sees("ag-1", "activeUsers", "id") === "ONE,PUSHED" && sees("ag-2", "activeUsers", "id") === "TWO", sees("ag-1", "activeUsers", "id"));
    check("a team leader also sees the other agents' vouchers, never the business's", sees("boss", "vouchers") === "AGEND,ONE,PUSHED,TWO", sees("boss", "vouchers"));
    const r1 = (staff as unknown as { filterByScope: (s: unknown, k: string, v: unknown) => Row[] }).filterByScope(staff.agentScope(session("ag-1")), "routers", s.getState("routers")!.value);
    check("who is online on the router: their own customers", r1[0]?.liveUsers?.join() === "ONE,PUSHED", r1);
    const back = mergeForWrite(session("ag-1"), "routers", r1, s.getState("routers")!.value) as Row[];
    check("their save does not take the others off the router", back[0]?.liveUsers?.join() === "OWN,ONE,PUSHED", back);
    const made = mergeForWrite(session("ag-1"), "voucherBatches", [B("b-new", { agentId: "agent-owner-default", assignedAgentIds: ["ag-2"] }), B("b-a1", { agentId: "ag-1", reference: "My name" }), B("b-push", { assignedAgentIds: ["ag-1", "ag-2"] })], s.getState("voucherBatches")!.value) as Row[];
    const of = (id: string) => made.find((b) => b.id === id);
    check("a batch an agent makes is theirs, and they cannot push one", of("b-new")?.agentId === "ag-1" && !of("b-new")?.assignedAgentIds.length && of("b-push")?.assignedAgentIds.join() === "ag-1", made);
    check("they can name their batch, and the business's batches stay", of("b-a1")?.reference === "My name" && !!of("b-own") && !!of("b-a2"), made.map((b) => b.id));

    // --- a voucher added to another
    const num = (n: number) => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; };
    (await import("../src/server/radius")).handleAccounting({ code: 4, id: 1, auth: Buffer.alloc(16), attrs: [[1, "OWN"], [40, num(1)], [44, "s-OWN"], [46, num(0)], [31, mac(2)], [32, IP]].map(([type, v]) => ({ type, value: Buffer.from(v as never) })) } as never, IP);
    const post = async (r: { POST: (q: Request) => Promise<Response> }, b: unknown, h: Record<string, string> = { cookie: owner }) => { const a = await r.POST(new Request("http://x.test/", { method: "POST", headers: { "content-type": "application/json", "user-agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148", ...h }, body: JSON.stringify(b) })); return { status: a.status, body: (await a.json().catch(() => ({}))) as Row }; };
    const page = async (code: string) => (await usage.GET(new Request(`http://x.test/?code=${code}`, { headers: { cookie: owner } }))).json() as Promise<Row>;
    const portal = { "x-hsp-rt": RT };
    let r = await post(login, { username: "add1", password: "add1", mac: mac(2) }, portal);
    check("the second voucher is added", r.body.code === "added" && findVoucher("add1")?.addedTo === "OWN", r);
    await post(opened, { mac: mac(2) }, portal);
    const first = await page("OWN"), second = await page("add1");
    check("the first one's details show both and the total", first.joined?.holder === "OWN" && first.joined.vouchers.map((v: Row) => v.code).join() === "OWN,add1" && first.joined.seconds === 7200, first.joined);
    check("its history names the voucher that was added, and that it counts", first.history?.some((h: Row) => h.kind === "bought" && h.code === "add1" && h.sale?.counted === true && h.sale.price === 5), first.history);
    check("the added one's details say where it went, with its own price and time", second.joined?.holder === "OWN" && second.voucher?.packageName === "Hour" && second.joined.vouchers[1].seconds === 3600 && !second.history.length && !second.balance, second.joined);
    check("both name the same phone", first.devices?.length > 0 && JSON.stringify(first.devices) === JSON.stringify(second.devices) && first.devices[0].mac === mac(2), [first.devices, second.devices]);
    check("the login page opening by itself is written down", first.opened?.at(-1)?.popUp === true && second.opened?.length === first.opened?.length, first.opened);
    check("an opening is not written for a router nobody knows", (await post(opened, { mac: mac(2) }, { "x-hsp-rt": "nobodynobody1234" })).status === 204 && (await signal.openedOf(t.id, "OWN", now - H)).length === 1);

    // --- the revenue
    const counts = (code: string) => { const v = findVoucher(code) ?? list<Row>("salesHistory").find((x) => x.code === code); return !!v && isSale(v as never); };
    check("an added voucher counts", counts("add1"));
    r = await post(act, { codes: ["add1"], action: "free" });
    check("the owner can take it out of the revenue", r.status === 200 && !counts("add1") && findVoucher("add1")?.addedTo === "OWN", r);
    r = await post(act, { codes: ["add1"], action: "paid" });
    check("and count it again", r.status === 200 && counts("add1") && findVoucher("add1")?.status === "Expired", r);
    r = await post(cust, { code: "ENDED", action: "renew", count: true });
    const sale = () => list<Row>("salesHistory").find((x) => x.code === "ENDED-R1");
    check("a renewal that was paid is a sale of today at the package's price", r.status === 200 && counts("ENDED-R1") && sale()?.soldPrice === 5 && Number(sale()?.usedAtMs) >= now && sale()?.renewalOf === "ENDED" && sale()?.soldBatch?.routerIps?.[0] === IP, [r, sale()]);
    const hist = (await page("ENDED")).history as Row[];
    check("the details say it is counted", hist.some((h) => h.kind === "renew" && h.sale?.code === "ENDED-R1" && h.sale.counted), hist);
    r = await post(act, { codes: ["ENDED-R1"], action: "free" });
    check("it can be taken out", r.status === 200 && !counts("ENDED-R1"), r);
    r = await post(act, { codes: ["ENDED-R1"], action: "paid" });
    check("and put back", r.status === 200 && counts("ENDED-R1"), r);
    check("nobody signs in with the record of a renewal", !(await post(login, { username: "ENDED-R1", password: "ENDED-R1", mac: mac(5) }, portal)).body.valid);
    s.setState("vouchers", list<Row>("vouchers").map((v) => (v.code === "ENDED" ? { ...v, expiresAtMs: Date.now() - 1000 } : v)), "server");
    r = await post(cust, { code: "ENDED", action: "renew", count: false });
    check("renewed without counting: recorded, no revenue", r.status === 200 && !!list<Row>("salesHistory").find((x) => x.code === "ENDED-R2") && !counts("ENDED-R2"), r);
    r = await post(cust, { code: "AGEND", action: "renew", count: true });
    check("a renewal of an agent's voucher is that agent's sale", r.status === 200 && sees("ag-1", "salesHistory") === "AGEND-R1" && sees("ag-2", "salesHistory") === "", [r, sees("ag-1", "salesHistory")]);
  });
  console.log(`${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
