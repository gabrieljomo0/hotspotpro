// The data split over many small rows: nothing is lost between versions, restarts, failures and deletes.
// No network: fetch is a small stand-in for Supabase.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
process.env.HOTSPOTPRO_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hsp-split-"));
process.env.SUPABASE_URL = "https://fake.test";
process.env.SUPABASE_SERVICE_ROLE_KEY = "k".repeat(40);
let passed = 0, failed = 0;
const check = (name: string, ok: boolean, detail: unknown = "") => { if (ok) passed += 1; else failed += 1; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  ${JSON.stringify(detail)?.slice(0, 400)}`}`); };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type R = { id: string; body: unknown; updated_at: string };
const rows = new Map<string, R>();
let down = false, bytes = 0, posts = 0, sentIds: string[] = [];
globalThis.fetch = (async (input: string | URL | Request, init: RequestInit = {}) => {
  await sleep(1);
  if (down) return new Response("down", { status: 503 });
  const q = new URL(String(input)).searchParams;
  const fits = (r: R) => {
    const id = q.get("id") ?? "";
    if (id.startsWith("eq.") && r.id !== id.slice(3)) return false;
    if (id.startsWith("like.") && !r.id.startsWith(id.slice(5).replace(/\*$/, ""))) return false;
    const gt = /id\.gt\."(.*)"/.exec(q.get("and") ?? "");
    return !gt || r.id > gt[1];
  };
  if (init.method === "POST") {
    posts += 1;
    const sent = [JSON.parse(String(init.body))].flat() as R[];
    bytes += String(init.body).length;
    const keep = String((init.headers as Record<string, string>).Prefer).includes("ignore-duplicates");
    for (const r of sent) { sentIds.push(r.id); if (!(keep && rows.has(r.id))) rows.set(r.id, structuredClone(r)); }
    return new Response(null, { status: 201 });
  }
  const found = [...rows.values()].filter(fits).sort((a, b) => (a.id < b.id ? -1 : 1));
  if (init.method === "DELETE") { if (!q.get("and")) for (const r of found) rows.delete(r.id); return new Response(null, { status: 204 }); }
  if (q.get("order")?.startsWith("updated_at")) found.sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  return Response.json(structuredClone(found.slice(0, Number(q.get("limit") ?? 1000))));
}) as typeof fetch;
const quiet = console.error; console.error = () => undefined;

(async () => {
  const s = await import("../src/server/store");
  const sp = await import("../src/server/splitStore");
  const plain = (x: unknown) => JSON.parse(JSON.stringify(x));
  const same = (a: unknown, b: unknown) => { const o = (v: unknown): unknown => (Array.isArray(v) ? v.map(o) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).sort(([p], [q]) => (p < q ? -1 : 1)).map(([k, x]) => [k, o(x)])) : v); return JSON.stringify(o(a)) === JSON.stringify(o(b)); };
  const boot = async () => { const saved = await sp.loadWhenReady(5); if (saved) s.adoptDatabase(saved.body); await s.startSplitSaving(!!saved?.split, saved?.ids); return saved; };

  // The document as the version before this one leaves it.
  const a = s.createTenant({ name: "Ama", ownerAccountId: "o1" }), b = s.createTenant({ name: "Kofi", ownerAccountId: "o2" });
  s.withTenant(a.id, () => { s.setState("routers", [{ ip: "10.0.0.1", provisioningToken: "tokA" }], "t"); s.setState("vouchers", Array.from({ length: 3000 }, (_, i) => ({ code: `A${i}`, status: "Available", packageName: "Day" })), "t"); s.savePayment({ id: "pay1", createdAt: "x", amount: 5 } as never); s.recordBeat("tokA"); });
  s.withTenant(b.id, () => s.setState("vouchers", [{ code: "K1", status: "Available" }], "t"));
  await s.flush();
  const old = plain(s.currentDatabase());
  check("the older version keeps everything in one row", rows.size === 1 && rows.has("main"));

  await sleep(5);
  const first = await boot();
  check("first start: taken over from the one row", first?.split === false && same(s.currentDatabase(), old));
  check("…and split into small rows, the old row still there", rows.has("root") && rows.has(`t|${a.id}|s|vouchers`) && same(rows.get("main")?.body, old), [...rows.keys()]);

  posts = 0; bytes = 0; sentIds = [];
  s.withTenant(a.id, () => s.setState("packages", [{ id: "p1", name: "Day" }], "t"));
  await s.flush();
  check("one change sends only what changed", sentIds.sort().join() === [`t|${a.id}|core`, `t|${a.id}|s|packages`].join() && bytes < 1000 && posts === 1, { sentIds, bytes });
  sentIds = [];
  s.withTenant(a.id, () => { for (let i = 0; i < 50; i += 1) s.recordBeat("tokA"); });
  await sleep(400);
  check("check-ins of routers wait and go together", sentIds.length === 0, sentIds);
  await s.flush();
  check("…and are saved", sentIds.includes(`t|${a.id}|d|beats`));
  sentIds = []; await s.flush(); (s.withTenant(a.id, () => s.getState("vouchers")!.value) as { code: string }[])[0].code = "QUIET";
  for (let i = 0; i < 2; i += 1) s.withTenant(a.id, () => s.renameTenant(a.id, "Ama 2"));
  await s.flush();
  check("a change nobody announced is found when the business is compared", sentIds.includes(`t|${a.id}|s|vouchers`), sentIds);

  await sleep(5);
  let now = plain(s.currentDatabase());
  let again = await boot(); // as after a crash: main is old
  check("after a crash the newest copy is used, complete", again?.split === true && same(s.currentDatabase(), now));

  down = true;
  s.withTenant(b.id, () => s.setState("vouchers", [{ code: "K1" }, { code: "K2" }], "t"));
  const t0 = Date.now(); void s.flush(); await sleep(300); down = false;
  for (let i = 0; i < 60 && !JSON.stringify(rows.get(`t|${b.id}|s|vouchers`)?.body).includes("K2"); i += 1) await sleep(100);
  check("a save that failed is tried again by itself", JSON.stringify(rows.get(`t|${b.id}|s|vouchers`)?.body).includes("K2"), Date.now() - t0);

  // An orderly stop, then the older version runs for a while, then this one again.
  await s.flush(true); now = plain(s.currentDatabase());
  check("an orderly stop leaves the whole document for the older version", same(rows.get("main")?.body, now));
  await sleep(5);
  const body = rows.get("main")!.body as { data: Record<string, { state: Record<string, unknown> }> };
  (body.data[b.id].state.vouchers as { value: unknown }).value = [{ code: "OLDVERSION" }]; delete body.data[a.id].state.packages;
  rows.set("main", { id: "main", body, updated_at: new Date().toISOString() });
  again = await boot();
  const vouchers = s.withTenant(b.id, () => s.getState("vouchers")?.value) as { code: string }[];
  check("what the older version saved is kept", again?.split === false && vouchers[0].code === "OLDVERSION" && s.withTenant(a.id, () => s.getState("packages")) === null, vouchers);
  s.withTenant(b.id, () => s.setState("x", 1, "t")); await s.flush(); await sleep(5);
  again = await boot();
  check("…also what it had taken away does not come back", again?.split === true && s.withTenant(a.id, () => s.getState("packages")) === null && (s.withTenant(b.id, () => s.getState("vouchers")?.value) as { code: string }[])[0].code === "OLDVERSION");

  // Clearing and deleting.
  s.clearTenant(a.id, "history"); await s.flush(); await sleep(5); await boot();
  check("cleared history stays cleared after a restart, the routers stay", s.withTenant(a.id, () => s.getState("vouchers") === null && !!s.getState("routers") && s.getPayment("pay1") === null));
  s.deleteTenant(b.id); await s.flush();
  check("a deleted business leaves no rows", ![...rows.keys()].some((k) => k.includes(b.id)), [...rows.keys()].filter((k) => k.includes(b.id)));
  const c = s.createTenant({ name: "New", ownerAccountId: "o3" }); s.withTenant(c.id, () => s.setState("routers", [{ ip: "1", provisioningToken: "tokC" }], "t")); await s.flush(); await sleep(5); await boot();
  check("a new business is there after a restart", s.tenantOfToken("tokC") === c.id && s.getTenant(c.id)?.name === "New");
  check("an unknown router is nobody's, until it is added", s.tenantOfToken("tokD") === null);
  s.withTenant(c.id, () => s.setState("routers", [{ ip: "1", provisioningToken: "tokD" }], "t"));
  check("…then it is found at once, and the old link is not", s.tenantOfToken("tokD") === c.id && s.tenantOfToken("tokC") === null);

  // Big and many: 300 rows of one page are read completely.
  for (let i = 0; i < 260; i += 1) { const t = s.createTenant({ name: `B${i}`, ownerAccountId: "x" }); s.withTenant(t.id, () => s.setState("vouchers", [{ code: `Z${i}` }], "t")); }
  await s.flush(); now = plain(s.currentDatabase()); await sleep(5); again = await boot();
  check("hundreds of businesses come back complete", again?.split === true && same(s.currentDatabase(), now), rows.size);

  console.error = quiet;
  console.log(`\n${passed} passed, ${failed} failed`);
  fs.rmSync(process.env.HOTSPOTPRO_DATA_DIR!, { recursive: true, force: true });
  process.exit(failed ? 1 : 0);
})();
