// Commands reach a router with its 2-second ping: one after the other, never twice, never lost.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
process.env.HOTSPOTPRO_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hsp-quick-"));
let passed = 0, failed = 0;
const check = (name: string, ok: boolean, detail: unknown = "") => { if (ok) passed += 1; else failed += 1; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  ${String(JSON.stringify(detail)).slice(0, 600)}`}`); };
(async () => {
  const s = await import("../src/server/store");
  const fp = await import("../src/server/fastPush");
  const ros = await import("../src/server/routeros");
  const { lintScript } = await import("../src/server/routeros-lint");
  const lines = ros.fastPushLines("https://api.example.com", "tok12345678");
  const lint = lintScript(lines.join("\n"), { addon: true });
  check("the ping script is well formed", lint.errors.length === 0, lint.errors);
  const event = /on-event="((?:\\.|[^"\\])*)"/.exec(lines[1])![1].replace(/\\(.)/g, "$1");
  const inner = lintScript(event, { addon: true });
  check("…also as the router runs it", inner.errors.filter((e) => !/start|unknown/i.test(e)).length === 0, inner.errors);
  let depth = 0, low = 0; for (const c of event.replace(/"(?:\\.|[^"\\])*"/g, "")) { if ("{([".includes(c)) depth += 1; if ("})]".includes(c)) depth -= 1; low = Math.min(low, depth); }
  check("…every bracket closed", depth === 0 && low === 0, depth);
  const used = new Set([...event.replace(/\\\$/g, "").matchAll(/\$([A-Za-z]\w*)/g)].map((m) => m[1])), made = new Set([...event.matchAll(/:(?:local|global|foreach) (\w+)/g)].map((m) => m[1]));
  check("…every name it uses is declared", [...used].every((n) => made.has(n)), [...used].filter((n) => !made.has(n)));

  const t = s.createTenant({ name: "n", ownerAccountId: "o" });
  s.withTenant(t.id, () => {
    const now = Date.now(), tok = "tok12345678";
    s.setState("routers", [{ ip: "10.0.0.1", provisioningToken: tok }], "t");
    s.queueJob(tok, ":put zero", "t");
    check("a router on the old ping still gets a full check-in", fp.pingAnswer(tok, false) === "1" && s.takeQueuedJobs(tok).length === 1);
    s.jobsFor(tok).forEach((j) => { s.startJob(j); s.finishJob(tok, j.id, true); });
    const a = s.queueJob(tok, ":put a", "t"), b = s.queueJob(tok, ":put b", "t");
    check("the first command goes out with the ping", fp.pingAnswer(tok, true) === `2${a.id}`);
    check("the big check-in carries none then", s.takeQueuedJobs(tok).length === 0);
    check("the second waits for the first", fp.pingAnswer(tok, true) === "0");
    s.startJob(a); check("…while it runs", s.nextQuickJob(tok, now + 5000) === "busy");
    s.finishJob(tok, a.id, true); check("then it goes at once", fp.pingAnswer(tok, true) === `2${b.id}`);
    check("lost on the way: sent again after 12 seconds", s.nextQuickJob(tok, now + 5000) === null && (s.nextQuickJob(tok, now + 14_000) as { id: string })?.id === b.id);
    check("downloaded once only", s.startJob(b) && !s.startJob(b));
    s.finishJob(tok, b.id, false); check("nothing left", fp.pingAnswer(tok, true) === "0");
    const c = s.queueJob(tok, "/system reboot", "t"); fp.pingAnswer(tok, true); s.startJob(c); const d = s.queueJob(tok, ":put d", "t");
    check("one that never answers (a restart) holds the next for 90 seconds only", s.nextQuickJob(tok, Date.now() + 60_000) === "busy" && (s.nextQuickJob(tok, Date.now() + 95_000) as { id: string })?.id === d.id);
    s.startJob(d); s.finishJob(tok, d.id, true);
    for (let i = 0; i < 6; i += 1) { const j = s.queueJob(tok, `:put "${"x".repeat(5000)}${i}"`, "t"); s.startJob(j); s.finishJob(tok, j.id, true); }
    check("finished commands are kept short", s.jobsFor(tok).filter((j) => j.script.length > 600).length <= 4 && s.jobsFor(tok).every((j) => j.status !== "queued"));
    const p1 = s.winboxPortOf("r1"), p2 = s.winboxPortOf("r2"), p3 = s.winboxPortOf("r3");
    check("every router has its own remote access port", p1 === 8291 && p2 === 20001 && p3 === 20002 && s.winboxPortOf("r2") === 20001, [p1, p2, p3]);
  });
  console.log(`\n${passed} passed, ${failed} failed`);
  fs.rmSync(process.env.HOTSPOTPRO_DATA_DIR!, { recursive: true, force: true });
  process.exit(failed ? 1 : 0);
})();
