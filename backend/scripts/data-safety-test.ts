// The saved data survives a database that is down, slow or failing. No network: fetch is replaced.
process.env.SUPABASE_URL = "https://fake.test";
process.env.SUPABASE_SERVICE_ROLE_KEY = "k".repeat(40);

let passed = 0, failed = 0;
const check = (name: string, ok: boolean, detail: unknown = "") => { if (ok) passed += 1; else failed += 1; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  ${String(detail)}`}`); };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const rows = new Map<string, { n: number }>();
let down = 0, reads = 0, writes = 0, open = 0, most = 0;
const deletes: string[] = [];
globalThis.fetch = (async (input: string | URL | Request, init: RequestInit = {}) => {
  const url = String(input), method = init.method ?? "GET";
  if (method === "GET") reads += 1;
  if (method === "POST") writes += 1;
  open += 1; most = Math.max(most, open);
  const sent = init.body ? JSON.parse(String(init.body)) as { id: string; body: { n: number } } : null;
  // The first save is the slowest, so overlapping saves would land in the wrong order.
  await sleep(method === "POST" && writes === 1 ? 60 : 5);
  open -= 1;
  if (down > 0) { down -= 1; if (down % 2) throw new Error("network down"); return new Response("down", { status: 503 }); }
  if (method === "GET") return Response.json(rows.has("main") ? [{ body: rows.get("main") }] : []);
  if (method === "DELETE") { deletes.push(url); return new Response(null, { status: 204 }); }
  const keep = String((init.headers as Record<string, string>).Prefer).includes("ignore-duplicates");
  if (sent && !(keep && rows.has(sent.id))) rows.set(sent.id, sent.body);
  return new Response(null, { status: 201 });
}) as typeof fetch;
console.error = () => undefined;

(async () => {
  const db = await import("../src/server/supabaseRemote");
  rows.set("main", { n: 1 });
  down = 3;
  const got = (await db.pullDatabaseWhenReady(5)) as { n: number };
  check("the server waits for the saved data instead of starting empty", got?.n === 1 && reads === 4, `${JSON.stringify(got)} reads ${reads}`);
  check("nothing is written while the data cannot be read", writes === 0, writes);
  rows.clear();
  check("a brand-new installation starts empty", (await db.pullDatabaseWhenReady(5)) === null);

  await Promise.all([2, 3, 4].map((n) => db.pushDatabase({ n }, 5)));
  check("the newest save wins, one at a time", rows.get("main")?.n === 4 && most === 1, `${rows.get("main")?.n} at once ${most}`);
  down = 3;
  await db.pushDatabase({ n: 5 }, 5);
  check("a failed save is tried again until it lands", rows.get("main")?.n === 5, rows.get("main")?.n);
  await db.pushDatabase({ n: 6 }, 5);
  check("saving goes on normally afterwards", rows.get("main")?.n === 6);

  const today = `backup-${new Date().toISOString().slice(0, 10)}`;
  await db.backupDatabase({ n: 6 });
  await db.backupDatabase({ n: 7 });
  check("one safety copy a day, the day's first is kept", rows.get(today)?.n === 6, rows.get(today)?.n);
  check("only old safety copies are deleted, never the live data", deletes.length === 2 && deletes.every((u) => /and=\(id\.like\.backup-\*,id\.lt\.backup-\d{4}-\d\d-\d\d\)$/.test(u)), deletes[0]);
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
