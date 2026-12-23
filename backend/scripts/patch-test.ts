// What a screen sends (frontend statePatch) must rebuild exactly that screen's list on the server, and points add up.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { applyPatch } from "../src/server/statePatch";
import { makePatch } from "../../frontend/components/dashboard/context/statePatch";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hsp-patch-"));
process.env.HOTSPOTPRO_DATA_DIR = dir;
delete process.env.SUPABASE_URL;
let passed = 0, failed = 0;
const check = (name: string, ok: boolean, detail: unknown = "") => { if (ok) passed += 1; else failed += 1; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  ${JSON.stringify(detail)}`}`); };
let seed = 7;
const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n;

(async () => {
  let bad: unknown = null;
  for (let t = 0; t < 4000 && !bad; t += 1) {
    const key = ["id", "code", "ip"][rnd(3)];
    const row = (i: number) => ({ [key]: `r${i}`, a: rnd(3), ...(rnd(2) ? { b: { c: rnd(2) } } : {}) });
    const base = Array.from({ length: rnd(8) }, (_, i) => row(i));
    let next = base.filter(() => rnd(4) > 0).map((r) => (rnd(3) ? r : row(Number(String(r[key]).slice(1)))));
    for (let i = 0; i < rnd(4); i += 1) next.splice(rnd(next.length + 1), 0, row(100 + i));
    if (!rnd(4)) next = next.reverse();
    const patch = makePatch(base, next);
    const got = patch ? applyPatch(base, patch) : next;
    if (JSON.stringify((got as object[]).map((r) => Object.entries(r).sort())) !== JSON.stringify(next.map((r) => Object.entries(r).sort()))) bad = { base, next, patch, got };
  }
  check("4000 random edits arrive exactly as made", !bad, bad);
  check("settings: only the changed keys travel", JSON.stringify(makePatch({ a: 1, b: 2, c: 3 }, { a: 1, b: 5 })) === JSON.stringify({ keys: { b: 5 }, drop: ["c"] }));
  check("lists without a name for each row are sent whole", makePatch([{ x: 1 }], [{ x: 2 }]) === null);

  const s = await import("../src/server/store");
  const { earnLoyalty, loyaltyRows } = await import("../src/server/loyalty");
  const { clearTenant } = s;
  const t = s.createTenant({ name: "l", ownerAccountId: "o" });
  s.withTenant(t.id, () => {
    s.setState("loyaltySettings", { all: { enabled: true, pointsPerHourOnline: 60 } }, "t");
    s.setState("packages", [{ name: "P", price: "GH₵ 4" }], "t");
    s.setState("vouchers", [{ code: "AA", packageName: "P", status: "Used", usedAtMs: 1, boundMac: "AA:BB:CC:DD:EE:FF" }], "t");
    const at = Date.now();
    for (let m = 0; m <= 10; m += 1) earnLoyalty("10.0.0.1", ["AA"], at + m * 61_000);
    const got = loyaltyRows().aabbccddeeff?.points ?? 0;
    check("ten minutes online at 60 an hour is ten points", Math.abs(got - 10.17) < 0.05, loyaltyRows());
    earnLoyalty("10.0.0.1", ["AA"], at + 90 * 60_000);
    check("time away earns nothing", loyaltyRows().aabbccddeeff?.points === got);
    s.setState("vouchers", [], "t");
    check("a cleaned up sale is remembered", (s.getState("salesHistory")?.value as unknown[])?.length === 1);
  });
  clearTenant(t.id, "all");
  check("clearing a business also clears its past sales and points", !s.withTenant(t.id, () => s.getState("salesHistory") || s.getState("loyaltyPoints")));
  await s.flush();
  fs.rmSync(dir, { recursive: true, force: true });
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
