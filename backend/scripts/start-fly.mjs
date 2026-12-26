import { spawn } from "node:child_process";

const relayOff = ["0", "off", "false", "no"].includes(String(process.env.HOTSPOTPRO_WINBOX_RELAY || "on").toLowerCase());
let stopping = false;
let relay = null;

// Started again when it ever stops; the server gives it the list of routers within a minute.
function startRelay() {
  relay = spawn("/usr/local/bin/winbox-relay", [], { stdio: "inherit" });
  relay.on("error", (error) => console.error("[start] relay:", error.message));
  relay.on("exit", () => { if (!stopping) setTimeout(startRelay, 2000); });
}
if (!relayOff) {
  startRelay();
  await new Promise((r) => setTimeout(r, 800));
}

const node = spawn(process.execPath, ["dist/server.mjs"], { stdio: "inherit" });
// A new version is coming: the server first saves what is still waiting. This process must not end before it.
for (const signal of ["SIGTERM", "SIGINT"]) process.on(signal, () => { stopping = true; node.kill(signal); });
node.on("exit", (code) => {
  stopping = true;
  relay?.kill();
  process.exit(code ?? 1);
});
