import { NextResponse } from "next/server";
import { sessionFromRequest } from "@/server/auth";
import { publicOrigin } from "@/server/provision";
import { routerActionScript } from "@/server/routerActions";
import { type IspLink } from "@/server/multiWan";
import { addAudit, currentTenantId, getState, jobsFor, queueJob, setState } from "@/server/store";

// Admin: the "Advanced" console. Queue RouterOS commands for one router; the router picks them up within
// about 3 seconds (it already calls the server that often, so this works from anywhere, behind any NAT,
// with no ports opened on the router) and reports whether each one ran.
//   GET  ?ip=<router ip>             -> recent commands and their status
//   POST { ip, script }              -> queue a command
//   POST { ip, action, multiWanMode, ispLinks } -> save Multi-WAN then queue apply
const MAX = 8000;
/** Push-to-router (portal files + packages + vouchers) can exceed 20k on busy sites. */
const ACTION_MAX = 60000;

function routerToken(ip: string): string | null {
  const value = getState("routers")?.value;
  if (!Array.isArray(value)) return null;
  const row = (value as { ip?: string; provisioningToken?: string }[]).find((r) => r && r.ip === ip);
  return row?.provisioningToken ?? null;
}

/** Persist Multi-WAN from Apply/Save before the job script is built. */
function saveMultiWan(ip: string, mode: string | undefined, links: IspLink[] | undefined) {
  if (!mode && !links) return;
  const value = getState("routers")?.value;
  if (!Array.isArray(value)) return;
  let changed = false;
  const primary = Array.isArray(links)
    ? links.map((l) => (l.interface || "").trim()).find((name) => /^(ether|sfp|sfp-sfpplus|sfpplus|lte|wlan|wifi|vlan|pppoe-out)[A-Za-z0-9._-]*$/.test(name))
    : undefined;
  const next = (value as Record<string, unknown>[]).map((row) => {
    if (!row || row.ip !== ip) return row;
    changed = true;
    return {
      ...row,
      ...(mode ? { multiWanMode: mode } : {}),
      ...(Array.isArray(links) ? { ispLinks: links } : {}),
      ...(primary ? { wanInterface: primary } : {}),
    };
  });
  if (changed) setState("routers", next, "router");
}

/**
 * Reset to default: the router record goes back to the network it was set up with (saved the first time
 * Router settings changed it), open ports close, and the saved Router settings for it are cleared.
 * Cudy / AP bindings and the Wi-Fi name and password are kept — they describe the site, not a mistake.
 */
function resetRouterRecord(ip: string) {
  const value = getState("routers")?.value;
  if (Array.isArray(value)) {
    const next = (value as Record<string, unknown>[]).map((row) => {
      if (!row || row.ip !== ip) return row;
      const original = (row.defaultSetup ?? {}) as { hotspotNetwork?: string; hotspotGatewayIp?: string; wanInterface?: string };
      return {
        ...row,
        ...(original.hotspotNetwork ? { hotspotNetwork: original.hotspotNetwork } : {}),
        ...(original.hotspotGatewayIp ? { hotspotGatewayIp: original.hotspotGatewayIp } : {}),
        ...(original.wanInterface ? { wanInterface: original.wanInterface } : {}),
        openPorts: [],
      };
    });
    setState("routers", next, "router");
  }
  const saved = getState("routerSettings")?.value;
  if (saved && typeof saved === "object" && !Array.isArray(saved) && ip in (saved as Record<string, unknown>)) {
    const rest = { ...(saved as Record<string, unknown>) };
    delete rest[ip];
    setState("routerSettings", rest, "server");
  }
}

export async function GET(request: Request) {
  const session = sessionFromRequest(request);
  if (!session || session.role !== "admin") return NextResponse.json({ message: "Admin only." }, { status: 401 });
  const ip = (new URL(request.url).searchParams.get("ip") ?? "").slice(0, 200);
  const token = routerToken(ip);
  if (!token) return NextResponse.json({ message: "This router has no setup link yet, so it cannot receive commands. Add it with the Add router page first." }, { status: 404 });
  return NextResponse.json({ jobs: jobsFor(token) }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const session = sessionFromRequest(request);
  if (!session || session.role !== "admin") return NextResponse.json({ message: "Admin only." }, { status: 401 });
  const body = (await request.json().catch(() => ({}))) as {
    ip?: string;
    script?: string;
    action?: string;
    multiWanMode?: string;
    ispLinks?: IspLink[];
    username?: string;
    mac?: string;
  };
  const ip = (body.ip ?? "").slice(0, 200);
  const token = routerToken(ip);
  if (!token) return NextResponse.json({ message: "This router has no setup link yet, so it cannot receive commands." }, { status: 404 });
  if (body.action === "multiwan") saveMultiWan(ip, body.multiWanMode, body.ispLinks);
  if (body.action === "reset-defaults") resetRouterRecord(ip);
  if (body.action === "remote-winbox" || body.action === "remote-winbox-off") {
    const value = getState("routers")?.value;
    if (Array.isArray(value)) {
      const next = (value as Record<string, unknown>[]).map((row) => {
        if (!row || row.ip !== ip) return row;
        const on = body.action === "remote-winbox";
        if (!on) {
          return {
            ...row,
            remoteAccessEnabled: false,
            remoteAccessHold: true,
            winboxReach: "lan",
            winboxAddress: "192.168.88.1",
            wireguardTunnelIp: null,
            wireguardConfig: null,
          };
        }
        // Assign the Back To Home management IP immediately; the .conf file may arrive on the next check-ins.
        return {
          ...row,
          remoteAccessEnabled: true,
          remoteAccessHold: false,
          winboxReach: row.winboxReach === "direct" ? "direct" : "relay",
          winboxAddress: row.winboxReach === "direct" && row.winboxAddress ? row.winboxAddress : "192.168.216.1",
          wireguardTunnelIp: row.winboxReach === "direct" ? row.wireguardTunnelIp ?? null : "192.168.216.1",
        };
      });
      setState("routers", next, "router");
    }
  }
  const origin = publicOrigin(request);
  const input = {
    origin,
    token,
    username: body.username,
    mac: body.mac,
  };
  const built = body.action ? routerActionScript(body.action, input) : null;
  if (body.action && !built) return NextResponse.json({ message: "Unknown router action." }, { status: 400 });
  const script = (built ?? body.script ?? "").replace(/\r/g, "").trim();
  if (!script) return NextResponse.json({ message: "Type a RouterOS command first." }, { status: 400 });
  const limit = built ? ACTION_MAX : MAX;
  if (script.length > limit) return NextResponse.json({ message: `Too long (maximum ${limit} characters).` }, { status: 400 });

  // takeQueuedJobs runs oldest first. queueJob prepends — so the first queueJob() here runs first.
  let job;
  if (body.action === "push-to-router") {
    const packagesOnly = routerActionScript("sync-packages", input);
    const ps = (packagesOnly ?? "").replace(/\r/g, "").trim();
    if (ps && ps.length <= ACTION_MAX) {
      job = queueJob(token, ps, session.email); // runs first → User Profiles
    }
    job = queueJob(token, script, session.email); // portal push
    const vouchers = routerActionScript("sync-vouchers", input);
    const vs = (vouchers ?? "").replace(/\r/g, "").trim();
    if (vs && vs.length <= ACTION_MAX) queueJob(token, vs, session.email);
    const files = routerActionScript("sync-files", input);
    const fs = (files ?? "").replace(/\r/g, "").trim();
    if (fs && fs.length <= ACTION_MAX) queueJob(token, fs, session.email);
  } else {
    job = queueJob(token, script, session.email);
  }
  addAudit({ type: "router-command", text: `${session.email} queued a command for router ${body.ip}`, tenantId: currentTenantId(), actor: session.email });
  return NextResponse.json({ job });
}
