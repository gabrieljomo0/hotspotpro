// NetFlow v5 collector: routers' Traffic Flow sends "device ↔ remote address, bytes, when" here
// (UDP HOTSPOTPRO_FLOW_PORT, default 2055). siteUsage.ts turns it into sites per voucher.

import dgram from "node:dgram";
import { type Flow, flowPort, noteOtherPacket, recordFlows, siteTrackingEnabled } from "./siteUsage";
import { radiusBindHost } from "./radius";

const HEADER = 24;
const RECORD = 48;

const ip = (b: Buffer, o: number) => `${b[o]}.${b[o + 1]}.${b[o + 2]}.${b[o + 3]}`;

/** Parse one NetFlow v5 packet. Times are turned into wall-clock milliseconds. */
export function parseNetflowV5(msg: Buffer): Flow[] | null {
  if (msg.length < HEADER || msg.readUInt16BE(0) !== 5) return null;
  const count = msg.readUInt16BE(2);
  if (count === 0 || count > 30 || msg.length < HEADER + count * RECORD) return null;
  const sysUptime = msg.readUInt32BE(4);
  const nowMs = msg.readUInt32BE(8) * 1000 + Math.floor(msg.readUInt32BE(12) / 1e6);
  const flows: Flow[] = [];
  for (let i = 0; i < count; i += 1) {
    const o = HEADER + i * RECORD;
    const first = msg.readUInt32BE(o + 24);
    const last = msg.readUInt32BE(o + 28);
    // Uptime counters wrap after ~49 days; a "future" time means it wrapped, so treat it as now.
    const at = (t: number) => (t <= sysUptime ? nowMs - (sysUptime - t) : nowMs);
    flows.push({ src: ip(msg, o), dst: ip(msg, o + 4), bytes: msg.readUInt32BE(o + 20), first: at(first), last: at(last), sport: msg.readUInt16BE(o + 32), dport: msg.readUInt16BE(o + 34), proto: msg[o + 38] });
  }
  return flows;
}

const g = globalThis as unknown as { __hpNetflow?: dgram.Socket };

export function startNetflow() {
  if (g.__hpNetflow || !siteTrackingEnabled() || process.env.HOTSPOTPRO_FLOW_LISTEN === "off") return;
  const socket = dgram.createSocket("udp4");
  g.__hpNetflow = socket;
  const port = flowPort();
  const host = radiusBindHost();
  socket.on("error", (error) => {
    console.error(`[hotspotpro] traffic flows could not start on UDP ${port} (${host}): ${(error as Error).message}`);
    socket.close();
  });
  socket.on("message", (msg, rinfo) => {
    try {
      const flows = parseNetflowV5(msg);
      if (flows) recordFlows(rinfo.address, flows);
      else noteOtherPacket();
    } catch (error) {
      console.error("[hotspotpro] traffic flow error:", error);
    }
  });
  socket.on("listening", () => console.log(`[hotspotpro] traffic flows listening on ${host}:${port}/udp`));
  socket.bind(port, host);
}
