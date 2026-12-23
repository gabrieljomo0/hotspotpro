// The login page a router opens is always ours: check-in and buttons, for a New and an Existing Router.
import fs from "fs";
import os from "os";
import path from "path";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "hp-portal-"));
process.env.HOTSPOTPRO_DATA_DIR = data;
const NEW = "n".repeat(80), OLD = "e".repeat(80);
const origin = "https://example.test";
const long = "A very long business name for this WiFi page 12345678";
fs.writeFileSync(path.join(data, "db.json"), JSON.stringify({
  version: 2, platform: {}, accounts: [], events: [], audit: [],
  tenants: { t1: { id: "t1", tag: "A", name: "A", ownerAccountId: null, status: "active", createdAt: new Date().toISOString() } },
  data: { t1: { provisioning: {}, beats: {}, jobs: {}, outages: {}, outageLog: {}, usage: {}, nas: {}, nasLinks: {}, radiusSessions: {}, payments: [], smsLog: [], seq: 1, state: {
    routers: { value: [{ ip: "10.0.0.1", name: "New", provisioningToken: NEW, routerType: "New Router" }, { ip: "10.0.0.2", name: "Old", provisioningToken: OLD, routerType: "Existing Router" }], version: 1 },
    captivePortalConfigs: { value: { "10.0.0.2": { businessNameOverride: long, loginButtonText: "Connect to the WiFi now!" } }, version: 1 },
  } } },
}));

let passed = 0, failed = 0;
const check = (name: string, ok: boolean, detail: unknown = "") => { if (ok) passed += 1; else failed += 1; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  ${String(detail).slice(0, 300)}`}`); };

/** Quotes closed and brackets paired outside strings, on every line. */
function unbalanced(script: string): string {
  for (const line of script.split("\n")) {
    if (line.trim().startsWith("#")) continue;
    const bare = line.replace(/"(?:\\[\s\S]|[^"\\])*"/g, "");
    if (bare.includes('"')) return line;
    for (const [a, b] of ["{}", "[]", "()"]) if (bare.split(a).length !== bare.split(b).length) return line;
  }
  return "";
}

(async () => {
  const store = await import("../src/server/store");
  const { controlScript } = await import("../src/server/control");
  const { routerActionScript } = await import("../src/server/routerActions");
  const { scriptFor } = await import("../src/server/provision");
  const pages = await import("../src/server/hotspotPages");
  await store.withTenant("t1", async () => {
    const OFF = '/ip hotspot disable [find where name!="hotspotpro"]';
    const adopts = (s: string) => s.includes('/ip hotspot profile find where name!="hotspotpro"') && s.includes('"http-pap"');
    const scripts = (token: string) => ({
      "check-in": controlScript(token, origin) ?? "",
      "push to router": routerActionScript("push-to-router", { origin, token }) ?? "",
      "sync files": routerActionScript("sync-files", { origin, token }) ?? "",
    });
    for (const [name, s] of Object.entries(scripts(OLD))) {
      check(`existing router, ${name}: its hotspots open our page and stay on`, adopts(s) && !s.includes(OFF));
      check(`existing router, ${name}: its DHCP, internet sharing and Wi-Fi are left alone`, !s.includes("/ip dhcp-server disable [find where name!=") && !s.includes('/ip firewall nat disable') && !s.includes("configuration.ssid="));
      check(`existing router, ${name}: every line is closed`, !unbalanced(s), unbalanced(s));
    }
    for (const [name, s] of Object.entries(scripts(NEW))) {
      check(`new router, ${name}: only our hotspot runs`, s.includes(OFF) && s.includes("html-directory=$hpDir"));
      check(`new router, ${name}: every line is closed`, !unbalanced(s), unbalanced(s));
    }
    // First setup and reprovision: our page lands before the hotspot starts; a running one is never stopped.
    for (const [name, token] of [["new", NEW], ["existing", OLD]] as const) {
      const s = scriptFor(token, { origin, wireless: true }) ?? "";
      const gate = s.indexOf(":set hpGate 1"), hold = s.indexOf("$hpGate = 1"), page = s.indexOf("/login.html\" dst-path"), sure = s.indexOf("Your HotspotPro login page is on the router."), on = s.indexOf("/ip hotspot enable [find where name=hotspotpro]");
      check(`${name} router setup: the hotspot starts only after our page is there`, gate > 0 && gate < hold && hold < page && page < sure && sure < on, [gate, hold, page, sure, on]);
      check(`${name} router setup: a running hotspot is not stopped`, s.split("/ip hotspot disable [find where name=hotspotpro]").length === 2 && s.includes("name=hotspotpro && disabled=no"));
      check(`${name} router setup: every line is closed`, !unbalanced(s), unbalanced(s));
    }
    for (const [name, s] of Object.entries(scripts(NEW))) {
      const bare = /\/file remove \[find where name=(\\?)"(flash\/)?hotspot\/(alogin|status|error|logout)\.html/g;
      const total = (s.match(bare) ?? []).length, guarded = (s.match(/!= "num"\) do=\{ \/file remove \[find where name="(flash\/)?hotspot\/(alogin|status|error|logout)\.html/g) ?? []).length;
      check(`${name}: our own pages are never deleted before the new copy is there`, total === guarded, [total, guarded]);
    }
    for (const page of ["login.html", "rlogin.html", "alogin.html", "status.html", "error.html", "logout.html", "login.html?offline=1"]) {
      const html = await pages.hotspotHtml(page.split("?")[0], new Request(`${origin}/${page}`), OLD).text();
      check(`${page} with long names can be read back by older RouterOS`, Buffer.byteLength(html) < 4096 && html.includes(pages.PORTAL_MARKER), Buffer.byteLength(html));
    }
    if (process.argv[2]) {
      fs.writeFileSync(path.join(process.argv[2], "login.html"), await pages.hotspotHtml("login.html", new Request(`${origin}/login.html?offline=1`), OLD).text());
      fs.writeFileSync(path.join(process.argv[2], "hotspotpro.css"), await pages.hotspotAsset("hotspotpro.css", OLD)!.text());
    }
  });
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
