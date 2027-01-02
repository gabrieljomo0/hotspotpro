import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import os from "node:os";
import { handleHttp } from "./http/adapter";
import { handleDoor } from "@/server/deviceDoor";
import { adoptDatabase, currentDatabase, DATA_DIR, flush, startSplitSaving } from "@/server/store";
import { backupDatabase, supabaseEnabled } from "@/server/supabaseRemote";
import { loadWhenReady } from "@/server/splitStore";
import { startRadius } from "@/server/radius";

const port = Number(process.env.PORT || process.env.HOTSPOTPRO_BACKEND_PORT || 4000);
const quiet = process.env.HOTSPOTPRO_LOG === "off";

// Safety copy of the data: one when the server starts, then one every 6 hours (the newest 20 are kept)
// in <data folder>/backups, so an update or a mistake can always be undone.
function backupData() {
  try {
    const file = path.join(DATA_DIR, "db.json");
    if (!fs.existsSync(file)) return;
    const dir = path.join(DATA_DIR, "backups");
    fs.mkdirSync(dir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    fs.copyFileSync(file, path.join(dir, `db-${stamp}.json`));
    const old = fs.readdirSync(dir).filter((f) => /^db-.*\.json$/.test(f)).sort().slice(0, -20);
    for (const f of old) fs.rmSync(path.join(dir, f), { force: true });
  } catch (error) {
    console.error("[hotspotpro] backup failed:", error);
  }
}
// One mistake somewhere must not take everybody down: it is written to the log and the server goes on.
// Only when they come without end is it better to save and start afresh.
let open = false;
let strays: number[] = [];
function stray(kind: string, error: unknown) {
  console.error(`[hotspotpro] ${kind}:`, error);
  if (!open) process.exit(1); // it could not even start: the host tries again
  const now = Date.now();
  strays = [...strays.filter((t) => now - t < 60_000), now];
  if (strays.length === 100) void shutdown(1);
}
process.on("unhandledRejection", (error) => stray("a promise failed and nobody was listening", error));
process.on("uncaughtException", (error) => stray("an error nobody caught", error));

backupData();
setInterval(backupData, 6 * 3600 * 1000).unref();

const server = http.createServer((req, res) => {
  if ((req.url ?? "").startsWith("/door/") && handleDoor(req, res)) return;
  const started = Date.now();
  handleHttp(req, res)
    .then((status) => {
      if (!quiet && !(req.url ?? "").startsWith("/api/state") && !(req.url ?? "").startsWith("/api/routers/")) {
        console.log(`${new Date().toISOString().slice(11, 19)} ${req.method} ${(req.url ?? "").split("?")[0]} ${status} ${Date.now() - started}ms`);
      }
    })
    .catch((error) => {
      console.error("[hotspotpro] unexpected error:", error);
      if (!res.headersSent) res.writeHead(500, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ message: "Something went wrong on the server." }));
    });
});

server.on("error", (error: NodeJS.ErrnoException) => {
  if (error.code === "EADDRINUSE") {
    console.error(`\n[hotspotpro] Port ${port} is already in use. Close the other program, or choose another port: PORT=4001 (set it in backend/.env).\n`);
  } else {
    console.error("[hotspotpro] server error:", error);
  }
  process.exit(1);
});

if (supabaseEnabled()) {
  const saved = await loadWhenReady();
  if (saved) {
    adoptDatabase(saved.body);
    // The safety copy first, before anything is written in the new way.
    await backupDatabase(currentDatabase());
  }
  void startSplitSaving(!!saved?.split, saved?.ids);
  setInterval(() => void backupDatabase(currentDatabase()), 6 * 3600 * 1000).unref();
}

// Connections stay open longer than the hosting's own limit (60 s), so it never sends a request on one that is
// just being closed; and a rush of new ones waits its turn instead of being refused.
server.keepAliveTimeout = 75_000;
server.headersTimeout = 80_000;
// Somebody who sends a request drop by drop, to keep the server waiting, is cut off.
server.requestTimeout = 120_000;
server.maxHeadersCount = 100;
server.listen(port, "0.0.0.0", 4096, () => {
  open = true;
  const lan = Object.values(os.networkInterfaces())
    .flatMap((list) => list ?? [])
    .filter((i) => i.family === "IPv4" && !i.internal)
    .map((i) => `http://${i.address}:${port}`);
  console.log("");
  console.log("  HotspotPro backend is running");
  console.log(`  API:       http://localhost:${port}/api/health`);
  if (lan.length) console.log(`  For routers on your network: ${lan.join("  ")}`);
  console.log(`  Data:      ${DATA_DIR}`);
  console.log("");
  startRadius();
  // Sites visited per voucher: traffic flows from routers (NetFlow v5).
  void import("@/server/netflow").then(({ startNetflow }) => startNetflow()).catch(() => undefined);
  void import("@/server/alerts").then(({ startRouterAlerts }) => startRouterAlerts()).catch(() => undefined);
  void import("@/server/freeYearReset").then(({ resetFreeYears }) => resetFreeYears()).catch((error) => console.error("[free years]", error));
  void import("@/server/examples").then(({ tidyExampleTexts }) => tidyExampleTexts()).catch((error) => console.error("[examples]", error));
  // Paystack: charge saved cards / wallets shortly before a subscription runs out.
  void import("@/server/billing").then(({ startAutoRenewals }) => startAutoRenewals()).catch(() => undefined);
  void import("@/server/latePayments").then(({ startLatePayments }) => startLatePayments()).catch(() => undefined);
  void import("@/server/shopAlerts").then(({ startOrderAlerts }) => startOrderAlerts()).catch(() => undefined);
  void import("@/server/ispSubscriptions").then(({ startIspReminders }) => startIspReminders()).catch(() => undefined);
  void import("@/server/winboxRelay")
    .then(({ startWinboxRelay }) => startWinboxRelay())
    .catch((error) => console.warn("[winbox-relay] not started:", error instanceof Error ? error.message : error));
});

let stopping = false;
async function shutdown(code = 0) {
  if (stopping) return;
  stopping = true;
  console.log("\n[hotspotpro] stopping...");
  // No new requests while the last changes are saved.
  (await import("@/server/changeWait")).wakeEverybody();
  server.close();
  server.closeIdleConnections();
  try { await Promise.race([Promise.all([flush(true), import("@/server/wifiSignal").then(({ flushSignals }) => flushSignals()), import("@/server/siteUsage").then(({ settleNames, flushSiteUsage }) => { settleNames(); return flushSiteUsage(); })]), new Promise((resolve) => setTimeout(resolve, 20_000))]); } catch { /* nothing to save */ }
  process.exit(code);
}
process.on("SIGINT", () => void shutdown());
process.on("SIGTERM", () => void shutdown());
