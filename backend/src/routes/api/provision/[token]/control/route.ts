import { allNames } from "@/server/fastPush";
import { checkInAnswer, uptimeSeconds, uptimeText } from "@/server/checkIn";
import { recordRouterStats } from "@/server/control";
import {
  bindHardwareToToken,
  duplicateHardwareScript,
  markDuplicateRouterAttempt,
  normalizeHardwareId,
} from "@/server/hardwareId";
import { publicOrigin } from "@/server/provision";

const TOKEN = /^[A-Za-z0-9_-]{8,128}$/;

// The router calls this about every 10 seconds (from the scheduler the setup
// script installs). It answers with RouterOS commands that match the app
// (internet on/off, portal, jobs) and counts as the router's "I'm alive" signal.
export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!TOKEN.test(token)) return new Response("unknown\n", { status: 404 });
  const query = new URL(request.url).searchParams;
  const number = (name: string) => {
    const value = Number(query.get(name));
    return Number.isFinite(value) && value >= 0 ? value : null;
  };
  const cpu = number("cpu");
  const free = number("free");
  const total = number("total");
  const memory = free !== null && total !== null && total > 0 ? Math.max(0, Math.min(100, Math.round((1 - free / total) * 100))) : null;
  const text = (name: string, pattern: RegExp) => {
    const value = query.get(name) ?? "";
    return pattern.test(value) ? value : null;
  };
  // A script writes it as 1w2d03:04:05; kept as people read it, 1w2d3h4m5s.
  const upSeconds = uptimeSeconds(query.get("up"));
  const uptime = upSeconds === null ? null : uptimeText(upSeconds);
  const version = text("ver", /^[0-9.]{1,16}$/);
  // ROS reports arch like arm, arm64, x86_64 — allow underscore.
  const architecture = text("arch", /^[A-Za-z0-9_-]{1,24}$/);
  const cpuCount = text("cpus", /^[0-9]{1,3}$/);
  const clients = number("active");
  const named = query.has("users")
    ? (query.get("users") ?? "").split(",").map((part) => part.trim()).filter((part) => /^[A-Za-z0-9_-]{1,32}$/.test(part)).slice(0, 40)
    : null;
  const users = named && allNames(token, named, clients);
  // Board names can include symbols (e.g. hAP ac²). Accept, then keep readable ASCII.
  const board = (() => {
    const raw = (query.get("board") ?? "").replace(/\+/g, " ").trim();
    if (!raw) return null;
    const clean = raw.replace(/[^A-Za-z0-9 ._+-]/g, " ").replace(/\s+/g, " ").trim().slice(0, 48);
    return clean || null;
  })();
  const identity = (() => {
    const raw = (query.get("id") ?? "").replace(/\+/g, " ").trim();
    if (!raw) return null;
    const clean = raw.replace(/[^A-Za-z0-9 ._+-]/g, " ").replace(/\s+/g, " ").trim().slice(0, 48);
    return clean || null;
  })();
  const channel = text("ch", /^(long-term|stable|testing|development)$/);
  const dns = text("dns", /^[A-Za-z0-9.-]{1,80}$/);
  const pub = text("pub", /^(?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\.(?:25[0-5]|2[0-4]\d|1?\d?\d)){3}$/);
  const wan = text("wanip", /^(?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\.(?:25[0-5]|2[0-4]\d|1?\d?\d)){3}$/);
  const serial = normalizeHardwareId(query.get("serial"));
  const softwareId = normalizeHardwareId(query.get("swid"));
  // Same physical MikroTik cannot be bound to a second dashboard router until the first is deleted.
  if (serial || softwareId) {
    const conflict = bindHardwareToToken(token, { serial, softwareId });
    if (conflict) {
      markDuplicateRouterAttempt(token, conflict);
      return new Response(duplicateHardwareScript(conflict), {
        headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
      });
    }
  }
  // The router's own logins (WinBox / WebFig): names and groups only, never passwords.
  const routerUsers = query.has("rusers")
    ? (query.get("rusers") ?? "")
        .split(",")
        .map((pair) => pair.trim().split(":"))
        .filter(([name, group]) => /^[A-Za-z0-9._@-]{1,32}$/.test(name ?? "") && /^[A-Za-z0-9._-]{1,32}$/.test(group ?? ""))
        .map(([name, group]) => ({ name, group }))
        .slice(0, 50)
    : null;
  // The router's real ports (ethernet, SFP, Wi-Fi), so the dashboard lists what this model really has.
  const ports = query.has("ports")
    ? (query.get("ports") ?? "").split(",").map((p) => p.trim()).filter((p) => /^[A-Za-z][A-Za-z0-9._-]{0,30}$/.test(p)).slice(0, 64)
    : null;
  // Devices the router hears on its ports (MNDP / LLDP / CDP): access points, switches, other MikroTiks.
  // "~" between devices, "!" between mac, address, identity, board, platform, interface.
  const neighbors = query.has("nb")
    ? (query.get("nb") ?? "")
        .split("~")
        .map((row) => row.split("!").map((x) => x.trim().slice(0, 64)))
        .filter(([mac]) => /^[0-9A-Fa-f]{2}(:[0-9A-Fa-f]{2}){5}$/.test(mac ?? ""))
        .map(([mac, address, identity, board, platform, iface]) => ({
          mac: mac.toUpperCase(),
          address: /^[0-9a-fA-F:.]{2,45}$/.test(address ?? "") ? address : "",
          identity: (identity ?? "").replace(/[<>"]/g, ""),
          board: (board ?? "").replace(/[<>"]/g, ""),
          platform: (platform ?? "").replace(/[<>"]/g, ""),
          iface: (iface ?? "").replace(/[^A-Za-z0-9._,;-]/g, ""),
        }))
        .slice(0, 25)
    : null;
  if (query.has("cpu") || query.has("free") || uptime || version || architecture || cpuCount || board || identity || channel || clients !== null || users || query.has("dns") || query.has("pub") || query.has("wanip") || serial || softwareId) {
    recordRouterStats(token, {
      cpu: cpu === null ? null : Math.max(0, Math.min(100, Math.round(cpu))),
      memory,
      uptime,
      version,
      architecture,
      cpuCount,
      board,
      identity,
      channel,
      clients,
      users,
      dns,
      pub,
      wan,
      serial,
      softwareId,
      ports,
      routerUsers,
      neighbors,
    });
  }
  const script = checkInAnswer(token, publicOrigin(request), uptime);
  if (!script) return new Response("unknown\n", { status: 404 });
  return new Response(script, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
}
