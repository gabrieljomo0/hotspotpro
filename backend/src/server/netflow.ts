// NetFlow collector (v5, v9 and IPFIX): routers' Traffic Flow sends "device ↔ remote address, bytes, when" here
// (UDP HOTSPOTPRO_FLOW_PORT, default 2055). siteUsage.ts turns it into sites per voucher.

import dgram from "node:dgram";
import { type Flow, flowPort, notePacket, recordFlows, siteTrackingEnabled } from "./siteUsage";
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

type Field = { id: number; len: number };
type Templates = Map<string, { fields: Field[]; size: number }>;

/**
 * NetFlow v9 (RouterOS's own default) and IPFIX: the router first describes its records in a template, then sends
 * records in that shape. A router with two ISPs may send the template from one address and the records from the
 * other, so a template is also kept without the address. Records that do not fit one are skipped.
 */
export function parseTemplated(msg: Buffer, from: string, templates: Templates, now = Date.now()): Flow[] | null {
  const version = msg.length >= 20 ? msg.readUInt16BE(0) : 0;
  if (version !== 9 && version !== 10) return null;
  const v9 = version === 9;
  const uptime = v9 ? msg.readUInt32BE(4) : 0;
  const domain = msg.readUInt32BE(v9 ? 16 : 12);
  const flows: Flow[] = [];
  const end = v9 ? msg.length : Math.min(msg.length, msg.readUInt16BE(2));
  for (let o = v9 ? 20 : 16; o + 4 <= end; ) {
    const set = msg.readUInt16BE(o);
    const next = o + msg.readUInt16BE(o + 2);
    if (next < o + 4 || next > end) break;
    let p = o + 4;
    if (set === (v9 ? 0 : 2)) {
      while (p + 4 <= next) {
        const id = msg.readUInt16BE(p);
        const count = msg.readUInt16BE(p + 2);
        p += 4;
        if (id < 256 || !count || p + count * 4 > next) break;
        const fields: Field[] = [];
        for (let i = 0; i < count && p + 4 <= next; i += 1) {
          const type = msg.readUInt16BE(p);
          const own = !v9 && (type & 0x8000) !== 0; // a maker's own field: four more bytes say whose
          fields.push({ id: own ? -1 : type, len: msg.readUInt16BE(p + 2) });
          p += own ? 8 : 4;
        }
        const size = fields.reduce((n, f) => n + f.len, 0);
        if (fields.length !== count || size < 1 || fields.some((f) => f.len === 0xffff)) continue;
        if (templates.size > 20_000) templates.clear();
        for (const key of [`${from}|${version}|${domain}|${id}`, `${version}|${domain}|${id}`]) templates.set(key, { fields, size });
      }
    } else if (set >= 256) {
      const t = templates.get(`${from}|${version}|${domain}|${set}`) ?? templates.get(`${version}|${domain}|${set}`);
      for (; t && p + t.size <= next; p += t.size) {
        const at = new Map<number, { o: number; len: number }>();
        let q = p;
        for (const f of t.fields) { if (!at.has(f.id)) at.set(f.id, { o: q, len: f.len }); q += f.len; }
        const num = (id: number) => { const f = at.get(id); return !f ? 0 : f.len <= 6 ? msg.readUIntBE(f.o, f.len) : f.len === 8 ? Number(msg.readBigUInt64BE(f.o)) : 0; };
        const addr = (id: number) => { const f = at.get(id); return f?.len === 4 ? ip(msg, f.o) : ""; };
        const src = addr(8);
        // After translation: a download's real destination is the device, not the router's ISP address.
        const real = addr(226);
        const dst = real && real !== "0.0.0.0" ? real : addr(12);
        const bytes = num(1) || num(23);
        if (!src || !dst || !bytes) continue;
        const when = (up: number, ms: number, s: number) => {
          const t0 = num(ms) || num(s) * 1000 || (v9 && num(up) && num(up) <= uptime ? now - (uptime - num(up)) : now);
          return Math.abs(t0 - now) < 86_400_000 ? t0 : now; // a router with a wrong clock
        };
        flows.push({ src, dst, bytes, first: when(22, 152, 150), last: when(21, 153, 151), sport: num(7), dport: (real && real !== "0.0.0.0" && num(228)) || num(11), proto: num(4) });
      }
    }
    o = next;
  }
  return flows;
}

const g = globalThis as unknown as { __hpNetflow?: dgram.Socket; __hpFlowTemplates?: Templates };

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
      const flows = parseNetflowV5(msg) ?? parseTemplated(msg, rinfo.address, (g.__hpFlowTemplates ??= new Map()));
      notePacket(msg.length > 1 ? msg.readUInt16BE(0) : -1);
      if (flows?.length) recordFlows(rinfo.address, flows);
    } catch (error) {
      console.error("[hotspotpro] traffic flow error:", error);
    }
  });
  socket.on("listening", () => console.log(`[hotspotpro] traffic flows listening on ${host}:${port}/udp`));
  socket.bind(port, host);
}
