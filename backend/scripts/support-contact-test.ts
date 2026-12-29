// Who customers can call on the login page, switched on or off, and when the network is locked.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.HOTSPOTPRO_DATA_DIR = mkdtempSync(join(tmpdir(), "hp-contact-"));
delete process.env.SUPABASE_URL;
let failed = 0;
const check = (name: string, ok: boolean, more?: unknown) => { if (!ok) failed += 1; console.log(`${ok ? "ok  " : "FAIL "} ${name}`, ok ? "" : JSON.stringify(more)); };

async function main() {
  const s = await import("../src/server/store");
  const { portalDesign, lockedPage } = await import("../src/server/hotspotPages");
  const { lockedContact } = await import("../src/server/supportContact");
  const account = (id: string, tenantId: string, role: string, x = {}) => s.saveAccount({ id, tenantId, role, name: id, email: `${id}@x.test`, createdAt: new Date().toISOString(), ...x } as never);
  const site = s.createTenant({ name: "Site", ownerAccountId: "root" });
  account("root", site.id, "superadmin");
  s.withTenant(site.id, () => s.setState("branding", { supportNumber: "0200000001" }, "server"));
  const t = s.createTenant({ name: "Shop", ownerAccountId: "own" });
  account("own", t.id, "admin", { phone: "0240000003" });
  s.withTenant(t.id, () => {
    const token = "tok-contact-1234";
    s.setState("routers", [{ ip: "10.0.0.1", name: "Shop", provisioningToken: token }], "server");
    const page = (config: Record<string, unknown>) => { s.setState("captivePortalConfigs", { "10.0.0.1": config }, "server"); return portalDesign(token, null); };
    const brand = (b: Record<string, unknown>) => s.setState("branding", b, "server");
    brand({});
    check("nothing written: nothing shown", page({}).supportPhone === "");
    check("locked with nothing written: the number on the account", lockedContact({}).supportPhone === "0240000003" && lockedPage(token).includes("0240000003"), lockedContact({}));
    brand({ supportNumber: "0200000001" });
    check("the site owner's number is never shown as theirs", page({}).supportPhone === "" && lockedContact({}).supportPhone === "0240000003");
    brand({ supportNumber: "0240000002", whatsappNumber: "0550000002" });
    let d = page({});
    check("the number under Settings is on the login page", d.supportPhone === "0240000002" && d.whatsapp === "0550000002" && /^\d{11,}$/.test(d.whatsappIntl), d);
    d = page({ supportPhone: "0240000009" });
    check("the page's own number wins, and is not mixed with the other", d.supportPhone === "0240000009" && d.whatsapp === "");
    d = page({ supportPhone: "0240000009", showSupportButton: false });
    check("switched off on the page: hidden", d.supportPhone === "" && !d.showSupport);
    check("locked: shown all the same", lockedPage(token).includes("0240000009"));
    brand({ supportNumber: "0240000002", showContactOnPortal: false });
    check("switched off under Settings: hidden", page({}).supportPhone === "");
    check("locked: shown all the same (Settings)", lockedPage(token).includes("0240000002"));
  });
  console.log(failed ? `${failed} failed` : "all passed");
  process.exit(failed ? 1 : 0);
}
void main();
