// What the super admin Overview needs to follow its date picker: data used per day and when subscriptions end.
// Run: npx tsx scripts/overview-period-test.ts
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.HOTSPOTPRO_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hotspotpro-overview-"));
process.env.HOTSPOTPRO_RADIUS = "off";
let passed = 0, failed = 0;
const check = (name: string, ok: boolean, detail: unknown = "") => { if (ok) passed += 1; else failed += 1; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  ${JSON.stringify(detail).slice(0, 400)}`}`); };

(async () => {
  const store = await import("../src/server/store");
  const stats = await import("../src/server/superStats");
  const now = Date.now(), DAY = 86400000;
  const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  const a = store.createTenant({ name: "First", ownerAccountId: null }), b = store.createTenant({ name: "Second", ownerAccountId: null });
  const info = (source: string, more = {}) => ({ source, lastSeen: new Date(now).toISOString(), ...more });
  store.withTenant(a.id, () => { store.noteNas("r1", info("1.1.1.1")); store.addUsage("r1", now, 100, 20); store.addUsage("r1", now - DAY, 50, 0); store.noteNas("demo", info("2.2.2.2", { simulatedFor: "2.2.2.2" })); store.addUsage("demo", now, 9999, 0); });
  store.withTenant(b.id, () => { store.noteNas("r2", info("3.3.3.3")); store.addUsage("r2", now, 5, 5); });
  const days = stats.dataDaysAll(now);
  check("data per day adds every business, without sample data", days[iso(now)] === 130 && days[iso(now - DAY)] === 50, days);

  for (const [t, name] of [[a, "R1"], [b, "R2"]] as const) store.withTenant(t.id, () => store.setState("routers", [{ id: name, name, ip: "10.0.0.1", vendor: "MikroTik" }], "test"));
  check("nothing ends while HotspotPro is free for everyone", stats.platformEarnings(100, "GHS", now).endings.length === 0);
  for (const [t, id] of [[a, "oa"], [b, "ob"]] as const) store.saveAccount({ id, email: `${id}@x.test`, passwordHash: "x", role: "admin", tenantId: t.id, createdAt: t.createdAt } as never);
  store.setPlatformSettings({ charging: { on: true, since: now }, monthlyFee: 40, site: { pricing: { freeMonths: 2 } } } as never);
  const sub = stats.subscriptionOf(store.listTenants().find((t) => t.id === a.id)!, now);
  const { endings } = stats.platformEarnings(100, "GHS", now);
  const dates = sub.routers?.length ? sub.routers.map((r) => r.untilMs) : [sub.untilMs];
  check("every trial or subscription is listed with the day it ends", endings.length === 2 && dates.every((d) => endings.some((e) => e.tenantId === a.id && e.untilMs === d)) && endings.every((e) => e.untilMs > now), { endings, sub });
  store.updateTenant(b.id, { status: "suspended" });
  check("a suspended business is not listed", stats.platformEarnings(100, "GHS", now).endings.every((e) => e.tenantId === a.id));
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
