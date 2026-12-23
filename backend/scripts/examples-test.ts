// The one-time tidy-up of old example texts, and what "clear" keeps. Works on a throw-away data folder.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hsp-examples-"));
process.env.HOTSPOTPRO_DATA_DIR = dir;
delete process.env.SUPABASE_URL;
let passed = 0, failed = 0;
const check = (name: string, ok: boolean, detail: unknown = "") => { if (ok) passed += 1; else failed += 1; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  ${JSON.stringify(detail)}`}`); };

(async () => {
  const s = await import("../src/server/store");
  const { tidyExampleTexts } = await import("../src/server/examples");
  const make = (name: string, role: "admin" | "superadmin", number: string) => {
    const t = s.createTenant({ name, ownerAccountId: `acc-${name}` });
    s.saveAccount({ id: `acc-${name}`, email: `${name}@x.test`, passwordHash: "x", role, tenantId: t.id, createdAt: t.createdAt });
    s.withTenant(t.id, () => {
      s.setState("branding", { businessName: name, supportNumber: number, supportEmail: "support@hotspotpro.com", pppoePortalUrl: "https://hotspotpro.example.com/subscribe" }, "t");
      s.setState("hotspotSettings", { redirectUrl: "https://hotspotpro.example.com/welcome", ssid: "My WiFi" }, "t");
      s.setState("agents", [{ id: "sample-ama" }, { id: "real" }], "t");
    });
    return t.id;
  };
  const get = (id: string, key: string) => s.withTenant(id, () => s.getState(key)?.value) as never as Record<string, string> & { id: string }[];
  const boss = make("boss", "superadmin", "0240000001"), copied = make("copied", "admin", "233240000001"), own = make("own", "admin", "0209999999");
  check("businesses with old example texts are tidied", tidyExampleTexts() === 3);
  check("the owner's number and email leave other businesses", get(copied, "branding").supportNumber === "" && get(copied, "branding").supportEmail === "", get(copied, "branding"));
  check("a business's own number stays", get(own, "branding").supportNumber === "0209999999", get(own, "branding"));
  check("the super admin's business keeps its details and examples", get(boss, "branding").supportNumber === "0240000001" && get(boss, "agents").length === 2);
  check("example web addresses go everywhere, real settings stay", [boss, copied, own].every((id) => get(id, "branding").pppoePortalUrl === "" && get(id, "hotspotSettings").redirectUrl === "" && get(id, "hotspotSettings").ssid === "My WiFi"));
  check("example agents leave other businesses, real ones stay", get(copied, "agents").map((a) => a.id).join() === "real");
  s.withTenant(own, () => s.setState("branding", { supportEmail: "support@hotspotpro.com" }, "t"));
  check("it runs only once", tidyExampleTexts() === 0 && get(own, "branding").supportEmail === "support@hotspotpro.com");
  s.updateTenant(own, { accessUntilMs: 123, handle: "ownwifi" });
  s.clearTenant(own, "all");
  check("clearing everything keeps the name, web address and subscription", s.getTenant(own)?.accessUntilMs === 123 && s.getTenant(own)?.handle === "ownwifi" && Object.keys(s.tenantData(own)!.state).join() === "branding" && get(own, "branding").businessName === "own");
  await s.flush();
  fs.rmSync(dir, { recursive: true, force: true });
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
