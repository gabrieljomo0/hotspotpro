// Sites visited per voucher: router report + NetFlow v5 packets → /api/reports/voucher-usage.
//   npm run build && node scripts/sites-test.mjs
import { spawn } from "node:child_process";
import dgram from "node:dgram";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const data = fs.mkdtempSync(path.join(os.tmpdir(), "hsp-sites-"));
const port = 5600 + Math.floor(Math.random() * 300);
const flowPort = 6000 + Math.floor(Math.random() * 300);
const base = `http://127.0.0.1:${port}`;

const child = spawn(process.execPath, ["dist/server.mjs"], {
  cwd: dir,
  env: { ...process.env, PORT: String(port), HOTSPOTPRO_DATA_DIR: data, HOTSPOTPRO_LOG: "off", HOTSPOTPRO_RADIUS: "off", NODE_ENV: "development",
    HOTSPOTPRO_FLOW_PORT: String(flowPort), HOTSPOTPRO_FLOW_HOST: "127.0.0.1", HOTSPOTPRO_RADIUS_BIND: "127.0.0.1", SUPABASE_URL: "", SUPABASE_SERVICE_ROLE_KEY: "" },
  stdio: ["ignore", "pipe", "pipe"],
});
let out = "";
child.stdout.on("data", (d) => (out += d));
child.stderr.on("data", (d) => (out += d));

let pass = 0, failed = 0;
const check = (name, ok, extra = "") => { ok ? pass++ : failed++; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : "  " + extra}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const send = (method, url, body, cookie = "", extra = {}) =>
  fetch(base + url, { method, headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}), ...extra }, body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body) });
const cookieOf = (r) => (r.headers.getSetCookie?.() ?? []).map((c) => c.split(";")[0]).filter((c) => !c.endsWith("=")).join("; ");

/** One NetFlow v5 packet: flows = [{ src, dst, bytes, agoMs }]. */
function netflow(flows) {
  const b = Buffer.alloc(24 + flows.length * 48);
  const now = Date.now();
  const uptime = 10_000_000;
  b.writeUInt16BE(5, 0); b.writeUInt16BE(flows.length, 2); b.writeUInt32BE(uptime, 4);
  b.writeUInt32BE(Math.floor(now / 1000), 8); b.writeUInt32BE((now % 1000) * 1e6, 12);
  flows.forEach((f, i) => {
    const o = 24 + i * 48;
    f.src.split(".").forEach((x, j) => (b[o + j] = Number(x)));
    f.dst.split(".").forEach((x, j) => (b[o + 4 + j] = Number(x)));
    b.writeUInt32BE(10, o + 16); b.writeUInt32BE(f.bytes, o + 20);
    b.writeUInt32BE(uptime - (f.agoMs ?? 0) - 120_000, o + 24); b.writeUInt32BE(uptime - (f.agoMs ?? 0), o + 28);
    b.writeUInt16BE(f.sport ?? 0, o + 32); b.writeUInt16BE(f.dport ?? 0, o + 34);
    b[o + 38] = 6;
  });
  return b;
}

try {
  for (let i = 0; i < 80 && !(await fetch(base + "/api/health").then((r) => r.ok).catch(() => false)); i += 1) await sleep(150);
  let r = await send("POST", "/api/auth/register", { name: "Platform Owner", businessName: "Owner WiFi", email: "owner@example.com", password: "a-good-password" });
  r = await send("POST", "/api/auth/register", { name: "Ama Owner", businessName: "Ama Net", email: "ama@example.com", password: "ama-password-1" });
  const ama = cookieOf(r);
  r = await send("POST", "/api/auth/register", { name: "Kofi Owner", businessName: "Kofi Net", email: "kofi@example.com", password: "kofi-password-1" });
  const kofi = cookieOf(r);
  const token = "tok-sites-12345678";
  check("Ama saves her router", (await send("PUT", "/api/state/routers", { value: [{ ip: "10.0.0.1", name: "Ama Router", status: "Online", provisioningToken: token }] }, ama)).status === 200);
  check("Ama saves a voucher", (await send("PUT", "/api/state/vouchers", { value: [{ code: "ABC123", password: null, packageName: "Daily", status: "Used", delivery: "Printed", saleType: "Cash", usedByCustomerId: null, redeemerPhone: null, generatedAt: new Date().toISOString(), generatedAtMs: Date.now(), agentId: "", batchId: null }] }, ama)).status === 200);

  const control = await (await fetch(`${base}/api/provision/${token}/control`)).text();
  check("check-in installs the sites report", control.includes("hotspotpro-sites") && control.includes(`/api/provision/${token}/sites`));
  check("check-in turns on traffic flow to the server", control.includes("traffic-flow") && control.includes(`port=${flowPort}`));
  // Each new line must stand on its own: balanced braces outside strings and closed strings, or RouterOS rejects the whole check-in.
  const balanced = (line) => {
    let depth = 0, inStr = false;
    for (let i = 0; i < line.length; i += 1) {
      const c = line[i];
      if (inStr) { if (c === "\\") i += 1; else if (c === '"') inStr = false; continue; }
      if (c === '"') inStr = true; else if (c === "{") depth += 1; else if (c === "}") depth -= 1;
      if (depth < 0) return false;
    }
    return depth === 0 && !inStr;
  };
  const siteLines = control.split("\n").filter((l) => l.includes("hotspotpro-sites") || l.includes("traffic-flow"));
  check("site lines are well-formed RouterOS", siteLines.length === 3 && siteLines.every(balanced), siteLines.filter((l) => !balanced(l)).join("\n").slice(0, 400));

  const report =
    "u=ABC123|10.5.50.20|aa:bb:cc:dd:ee:01;BAD USER|x|y;&f=true,1&d=" +
    "www.youtube.com=youtube-ui.l.google.com;youtube-ui.l.google.com=142.250.1.1;rr1---sn-abc.googlevideo.com=173.194.1.5;" +
    "news.bbc.co.uk=151.101.0.81;scontent.xx.fbcdn.net=157.240.1.35;";
  r = await send("POST", `/api/provision/${token}/sites`, report, "", { "content-type": "text/plain", "x-forwarded-for": "127.0.0.1" });
  const reply = await r.text();
  check("router report is accepted", r.status === 200 && reply.startsWith("ok 1 "), `${r.status} ${reply}`);
  {
    // Settings → Site blocking: what the router is given.
    const list = async (t = token) => await (await fetch(`${base}/api/provision/${t}/blocklist`)).text();
    const second = "tok-second-1234567";
    const rows = (await (await send("GET", "/api/state/routers", undefined, ama)).json()).value;
    await send("PUT", "/api/state/routers", { value: [...rows, { ip: "10.0.0.2", name: "Second Router", status: "Online", provisioningToken: second }] }, ama);
    // As saved before each router had its own list: it still covers both.
    await send("PUT", "/api/state/siteBlocking", { value: { adult: false, protect: false, domains: ["old-list.com"] } }, ama);
    check("site blocking: the older shared list still covers every router", (await list()).includes("old-list.com") && (await list(second)).includes("old-list.com"));
    check("site blocking: a change must name one of your routers", (await send("POST", "/api/site-blocking", { domains: [] }, ama)).status === 400 && (await send("POST", "/api/site-blocking", { router: "10.9.9.9", domains: [] }, ama)).status === 400);
    await send("POST", "/api/site-blocking", { router: "10.0.0.1", domains: [] }, ama);
    check("site blocking: changing one router leaves the other as it was", !(await list()).includes("old-list.com") && (await list(second)).includes("old-list.com"));
    const bare = await list();
    const post = (body) => send("POST", "/api/site-blocking", { router: "10.0.0.1", ...body }, ama);
    await post({ domains: ["tiktok.com"] });
    const some = await list();
    const on = await post({ protect: true });
    const all = await list();
    const lines = all.split("\n").filter(Boolean);
    check("site blocking: only what was chosen", !/ (static|filter|nat|address-list) add /.test(bare) && some.includes("tiktok.com") && !some.includes("hp-torrent") && !some.includes("1.1.1.3,"), some.slice(0, 300));
    check("site blocking: one switch covers torrents, pirated films, adult sites and private DNS", on.status === 200 && ["piratebay", "yts.mx", "BitTorrent protocol", "dst-port=853", "servers=1.1.1.3", "use-application-dns.net", "tiktok.com"].every((x) => all.includes(x)), all.slice(0, 300));
    check("site blocking: every line is well-formed, only for customers, and can be taken off", lines.every(balanced) && lines.filter((l) => l.includes("firewall filter add")).every((l) => l.includes("in-interface=$hpBlockIf") && l.includes('comment="HotspotPro block"')));
    const other = await list(second);
    check("site blocking: one router's switch and sites stay off the other", !other.includes("tiktok.com") && !other.includes("hp-torrent") && other.includes("old-list.com"));
    const seen = await (await send("GET", "/api/site-blocking", undefined, ama)).json();
    check("site blocking: the overview shows each router on its own", seen.routers.length === 2 && seen.routers[0].protect === true && seen.routers[1].protect === false && seen.routers[1].count === 1, JSON.stringify(seen.routers));
    check("site blocking: another business cannot read or change it", (await send("GET", "/api/site-blocking?router=10.0.0.2", undefined, kofi)).status === 404);
    check("site blocking: Telegram is left alone until it is chosen", !all.includes("hp-telegram"));
    await post({ domains: ["telegram.org"] });
    check("site blocking: choosing Telegram stops the app, not only the website", (await list()).includes("address=149.154.160.0/20"));
    await post({ protect: false, domains: [] });
    check("site blocking: switched off, everything is removed", !/ (static|filter|nat|address-list) add /.test(await list()));
  }
  check("unknown token is refused", (await send("POST", `/api/provision/tok-nobody-0000000/sites`, report, "", { "content-type": "text/plain" })).status === 404);

  // The router's 2-second ping says ABC123 is online (starts its on/off stretch).
  await send("GET", `/api/provision/${token}/pending?active=1&users=ABC123&away=`);
  const udp = dgram.createSocket("udp4");
  const MB = 1024 * 1024;
  const packet = netflow([
    { src: "173.194.1.5", dst: "10.5.50.20", bytes: 5 * MB },        // YouTube, down
    { src: "10.5.50.20", dst: "142.250.1.1", bytes: 200 * 1024 },     // YouTube (www.youtube.com → CNAME), up
    { src: "151.101.0.81", dst: "10.5.50.20", bytes: 1 * MB },        // bbc.co.uk, down
    { src: "157.240.1.35", dst: "10.5.50.20", bytes: 2 * MB },        // Facebook, down
    { src: "9.9.9.9", dst: "10.5.50.20", bytes: 512 * 1024 },         // no name
    { src: "8.8.8.8", dst: "10.5.50.99", bytes: 9 * MB },             // not a known device: ignored
  ]);
  await new Promise((res) => udp.send(packet, flowPort, "127.0.0.1", res));
  udp.close();
  await sleep(400);

  const usage = await (await send("GET", "/api/reports/voucher-usage?code=ABC123", undefined, ama)).json();
  const site = (n) => usage.sites?.find((s) => s.site === n);
  check("voucher found", usage.found === true && usage.voucher?.packageName === "Daily", JSON.stringify(usage).slice(0, 300));
  check("YouTube: CDN and CNAME both counted", site("YouTube")?.down === 5 * MB && site("YouTube")?.up === 200 * 1024, JSON.stringify(site("YouTube")));
  check("YouTube is the top site", usage.sites?.[0]?.site === "YouTube" && site("YouTube")?.kind === "video");
  check("Facebook named from its CDN", site("Facebook")?.down === 2 * MB && site("Facebook")?.kind === "social");
  check("other sites by main domain", site("bbc.co.uk")?.down === 1 * MB);
  check("unnamed traffic kept apart", site("Unnamed (no site name)")?.down === 512 * 1024);
  check("other devices' traffic ignored", !usage.sites?.some((s) => s.down >= 9 * MB));
  check("time on site is counted", (site("YouTube")?.minutes ?? 0) >= 2, String(site("YouTube")?.minutes));
  check("named sites counted (unnamed not)", usage.totals?.sites === 3, String(usage.totals?.sites));
  check("device recorded with its MAC", usage.devices?.length === 1 && usage.devices[0].mac === "AA:BB:CC:DD:EE:01" && usage.devices[0].router === "Ama Router", JSON.stringify(usage.devices));
  check("data by hour", usage.hourly?.length >= 1 && usage.hourly.reduce((n, h) => n + h.down + h.up, 0) === 8 * MB + 200 * 1024 + 512 * 1024);
  check("the page can tell whether the router sends its traffic", usage.tracking?.[0]?.sending === true && !!usage.tracking[0].lastTraffic, JSON.stringify(usage.tracking));
  check("the traffic target is made without a comment (RouterOS refuses one there)", siteLines.some((l) => l.includes("traffic-flow target add")) && !siteLines.some((l) => /traffic-flow target[^;}]*comment/.test(l)));
  check("router shows as reporting", usage.tracking?.[0]?.router === "Ama Router" && usage.tracking[0].online === 1);
  const yt = (usage.siteHours ?? []).filter((r) => r.site === "YouTube");
  check("sites per hour, for the hour-by-hour view", yt.length >= 1 && yt.reduce((n, r) => n + r.bytes, 0) === 5 * MB + 200 * 1024, JSON.stringify(yt));
  check("sign-in details come with the voucher", "password" in (usage.voucher ?? {}) && usage.voucher.limitBy, JSON.stringify(usage.voucher));
  const all = 8 * MB + 200 * 1024 + 512 * 1024;
  check("on/off stretch carries its data (no cloud login)", usage.timeline?.length === 1 && usage.timeline[0].bytes === all && usage.timeline[0].online, JSON.stringify(usage.timeline));
  const ro = await (await send("GET", `/api/reports/router-online?router=10.0.0.1&since=${Date.now() - 3600_000}`, undefined, ama)).json();
  check("customers online per hour on a router (real, from on/off history)", ro.hours?.length >= 1 && ro.hours[ro.hours.length - 1].users === 1, JSON.stringify(ro));
  check("another business cannot read that router", (await (await send("GET", "/api/reports/router-online?router=10.0.0.1", undefined, kofi)).json()).hours?.every((h) => h.users === 0) !== false);
  const vd = await (await send("GET", "/api/reports/voucher-data", undefined, ama)).json();
  check("data per voucher for the In use list", vd.data?.abc123 === all, JSON.stringify(vd));
  check("another business gets no voucher data", Object.keys((await (await send("GET", "/api/reports/voucher-data", undefined, kofi)).json()).data ?? {}).length === 0);
  // Traffic analytics for the whole business.
  const traffic = await (await send("GET", "/api/reports/traffic?range=today", undefined, ama)).json();
  check("traffic analytics: top site, busiest voucher, named share", traffic.sites?.[0]?.site === "YouTube" && traffic.sites[0].users === 1 && traffic.users?.[0]?.username === "ABC123" && traffic.totals?.sites === 3 && traffic.totals.named > 0.9, JSON.stringify(traffic).slice(0, 400));
  check("traffic analytics by router", (await (await send("GET", "/api/reports/traffic?range=7d&router=Ama%20Router", undefined, ama)).json()).totals?.users === 1);
  check("another business sees no traffic of it", (await (await send("GET", "/api/reports/traffic?range=7d", undefined, kofi)).json()).totals?.bytes === 0);

  const other = await (await send("GET", "/api/reports/voucher-usage?code=ABC123", undefined, kofi)).json();
  check("another business sees nothing of it", other.found === false && (other.sites ?? []).length === 0, JSON.stringify(other).slice(0, 200));
  check("needs a sign-in", (await send("GET", "/api/reports/voucher-usage?code=ABC123")).status === 401);

  // A router with two ISPs: its report comes from one address, its traffic from another one that only its ping used.
  const flowsFrom = (address, flows) => new Promise((res) => { const s = dgram.createSocket("udp4"); s.bind(0, address, () => s.send(netflow(flows), flowPort, "127.0.0.1", () => { s.close(); res(); })); });
  const usageOf = async (code, cookie) => (await send("GET", `/api/reports/voucher-usage?code=${code}`, undefined, cookie)).json();
  const down = (u, n) => u.sites?.find((x) => x.site === n)?.down ?? 0;
  const sites = (t, body, from) => send("POST", `/api/provision/${t}/sites`, body, "", { "content-type": "text/plain", "x-forwarded-for": from });
  await sites(token, "u=TWOISP|10.5.50.21|aa:bb:cc:dd:ee:02;ABC123|10.5.50.20|aa:bb:cc:dd:ee:01;&d=news.bbc.co.uk=151.101.0.81;", "127.0.0.1");
  await flowsFrom("127.0.0.2", [{ src: "151.101.0.81", dst: "10.5.50.21", bytes: 3 * MB }]);
  await sleep(200);
  check("traffic from an address the router never used is not taken", down(await usageOf("TWOISP", ama), "bbc.co.uk") === 0);
  await send("GET", `/api/provision/${token}/pending?active=1&users=ABC123&away=`, undefined, "", { "x-forwarded-for": "127.0.0.2" });
  await flowsFrom("127.0.0.2", [{ src: "151.101.0.81", dst: "10.5.50.21", bytes: 4 * MB }]);
  await sleep(200);
  check("traffic over the router's second ISP is counted", down(await usageOf("TWOISP", ama), "bbc.co.uk") === 4 * MB);

  // Another shop's router: downloads reported to its ISP address are matched by the connection the phone opened.
  const kofiToken = "tok-kofi-12345678";
  await send("PUT", "/api/state/routers", { value: [{ ip: "10.0.0.1", name: "Kofi Router", status: "Online", provisioningToken: kofiToken }] }, kofi);
  await sites(kofiToken, "u=NAT1|10.5.50.21|aa:bb:cc:dd:ee:03;&d=news.bbc.co.uk=151.101.0.81;", "127.0.0.3");
  await flowsFrom("127.0.0.3", [{ src: "151.101.0.81", dst: "192.168.1.134", bytes: 6 * MB, sport: 443, dport: 50123 }]);
  await flowsFrom("127.0.0.3", [
    { src: "10.5.50.21", dst: "151.101.0.81", bytes: 1000, sport: 50123, dport: 443 },
    { src: "151.101.0.81", dst: "192.168.1.134", bytes: 7 * MB, sport: 443, dport: 59999 }, // nobody opened it
  ]);
  await sleep(200);
  check("a download reported to the ISP address goes to the phone that opened it, once", down(await usageOf("NAT1", kofi), "bbc.co.uk") === 6 * MB, JSON.stringify((await usageOf("NAT1", kofi)).sites));
  // The same in NetFlow v9 (what a MikroTik sends unless told otherwise): the template first, then the records.
  const v9 = (records) => {
    const fields = [[8, 4], [12, 4], [7, 2], [11, 2], [4, 1], [1, 4], [22, 4], [21, 4], [226, 4], [228, 2]];
    const size = fields.reduce((n, f) => n + f[1], 0);
    const head = Buffer.alloc(20); head.writeUInt16BE(9, 0); head.writeUInt16BE(2, 2); head.writeUInt32BE(9_000_000, 4); head.writeUInt32BE(Math.floor(Date.now() / 1000), 8);
    const tpl = Buffer.alloc(8 + fields.length * 4); tpl.writeUInt16BE(0, 0); tpl.writeUInt16BE(tpl.length, 2); tpl.writeUInt16BE(256, 4); tpl.writeUInt16BE(fields.length, 6);
    fields.forEach(([id, len], i) => { tpl.writeUInt16BE(id, 8 + i * 4); tpl.writeUInt16BE(len, 10 + i * 4); });
    const data = Buffer.alloc(4 + records.length * size); data.writeUInt16BE(256, 0); data.writeUInt16BE(data.length, 2);
    records.forEach((r, i) => { let o = 4 + i * size; const a = (x) => { x.split(".").forEach((n) => (data[o++] = Number(n))); }; a(r.src); a(r.dst); data.writeUInt16BE(443, o); o += 2; data.writeUInt16BE(50999, o); o += 2; data[o++] = 6; data.writeUInt32BE(r.bytes, o); o += 4; data.writeUInt32BE(8_900_000, o); o += 4; data.writeUInt32BE(8_990_000, o); o += 4; a(r.real); data.writeUInt16BE(50999, o); });
    return { tpl: Buffer.concat([head, tpl]), data: Buffer.concat([head, data]) };
  };
  const raw = (address, buf) => new Promise((res) => { const s = dgram.createSocket("udp4"); s.bind(0, address, () => s.send(buf, flowPort, "127.0.0.1", () => { s.close(); res(); })); });
  const nine = v9([{ src: "151.101.0.81", dst: "192.168.1.134", real: "10.5.50.21", bytes: 2 * MB }]);
  await raw("127.0.0.3", nine.data); // before its template: cannot be read
  await raw("127.0.0.3", Buffer.from([0, 9, 0, 1])); // cut short
  await raw("127.0.0.3", nine.tpl);
  await raw("127.0.0.3", nine.data);
  await sleep(200);
  check("NetFlow v9 is read too, once its template is known", down(await usageOf("NAT1", kofi), "bbc.co.uk") === 8 * MB, JSON.stringify((await usageOf("NAT1", kofi)).sites));

  // Both shops behind one public address, both with a 10.5.50.21: nobody can say whose it is, so it is left out.
  await send("GET", `/api/provision/${kofiToken}/pending?active=1&users=NAT1&away=`, undefined, "", { "x-forwarded-for": "127.0.0.2" });
  await flowsFrom("127.0.0.2", [{ src: "151.101.0.81", dst: "10.5.50.21", bytes: 9 * MB }]);
  await sleep(200);
  check("two shops behind one address: unclear traffic goes to neither", down(await usageOf("NAT1", kofi), "bbc.co.uk") === 8 * MB && down(await usageOf("TWOISP", ama), "bbc.co.uk") === 4 * MB);

  // Saved after a minute: wait for the flush, then it must still be there (from the file).
  await sleep(61_000);
  const saved = fs.existsSync(path.join(data, "site-usage.json")) ? JSON.parse(fs.readFileSync(path.join(data, "site-usage.json"), "utf8")) : null;
  check("usage is saved", !!saved && Object.values(saved.sites).some((s) => s.site === "YouTube" && s.bytes_down === 5 * MB));
  const again = await (await send("GET", "/api/reports/voucher-usage?code=ABC123", undefined, ama)).json();
  check("no double counting after saving", again.sites?.find((s) => s.site === "YouTube")?.down === 5 * MB, JSON.stringify(again.sites?.[0]));
} catch (error) {
  failed++;
  console.log("FAIL  test crashed:", error);
} finally {
  child.kill();
  console.log(`\n${pass} passed, ${failed} failed`);
  if (failed) console.log(out.slice(-3000));
  fs.rmSync(data, { recursive: true, force: true });
  process.exit(failed ? 1 : 0);
}
