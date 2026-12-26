import { syncWinboxRelay } from "@/server/winboxRelay";
import { NextResponse } from "next/server";
import { sessionFromRequest } from "@/server/auth";
import { agentRouterAction } from "@/server/agentCustomer";
import { publicOrigin } from "@/server/provision";
import { routerActionScript } from "@/server/routerActions";
import { controlStatus } from "@/server/control";
import { type IspLink } from "@/server/multiWan";
import { routerLocked, ROUTER_UNPAID } from "@/server/accessGate";
import { mayUse, noteBalancing } from "@/server/pricing";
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
const LOGIN_NAME = /^[A-Za-z0-9._@-]{1,32}$/;
const GROUPS = ["full", "write", "read"];
/** No quotes, $, backslash, ;, braces or spaces: those would break the RouterOS command. */
const SAFE_PASSWORD = /^[^"\\$`;{}\s]{8,64}$/;

/**
 * A router login (WinBox / WebFig / SSH): add one, change its password or level, or remove it.
 * HotspotPro's own "hotspotpro" login is never touched.
 */
function routerUserScript(body: { op?: string; name?: string; password?: string; group?: string }):
  | { script: string; what: string; adminPassword: boolean }
  | { error: string } {
  const op = body.op ?? "";
  const name = String(body.name ?? "").trim();
  const password = String(body.password ?? "");
  const group = String(body.group ?? "full");
  if (!LOGIN_NAME.test(name)) return { error: "Use letters, numbers, dot, dash, underscore or @ for the login name." };
  if (name.toLowerCase() === "hotspotpro") return { error: "That login is used by HotspotPro to manage the router and cannot be changed here." };
  if ((op === "add" || op === "password") && !SAFE_PASSWORD.test(password)) {
    return { error: "The password needs 8 to 64 characters, with no spaces, quotes, $, ;, braces or backslashes." };
  }
  if ((op === "add" || op === "group") && !GROUPS.includes(group)) return { error: "Pick full, write or read access." };
  const wrap = (line: string, note: string) => `:do { ${line}; :log info "HotspotPro: ${note}" } on-error={ :log warning "HotspotPro: could not ${note}" }`;
  if (op === "add") {
    return {
      script: wrap(`:if ([:len [/user find where name="${name}"]] = 0) do={ /user add name="${name}" group=${group} password="${password}" } else={ /user set [find where name="${name}"] group=${group} password="${password}" }`, `login ${name} added (${group})`),
      what: `added router login ${name} (${group})`,
      adminPassword: name === "admin",
    };
  }
  if (op === "password") {
    return { script: wrap(`/user set [find where name="${name}"] password="${password}"`, `password changed for ${name}`), what: `changed the password of router login ${name}`, adminPassword: name === "admin" };
  }
  if (op === "group") {
    return { script: wrap(`/user set [find where name="${name}"] group=${group}`, `login ${name} is now ${group}`), what: `set router login ${name} to ${group}`, adminPassword: false };
  }
  if (op === "remove") {
    return { script: wrap(`/user remove [find where name="${name}"]`, `login ${name} removed`), what: `removed router login ${name}`, adminPassword: false };
  }
  return { error: "Unknown change." };
}

function markRouterRow(ip: string, patch: Record<string, unknown>) {
  const value = getState("routers")?.value;
  if (!Array.isArray(value)) return;
  setState("routers", (value as Record<string, unknown>[]).map((row) => (row && row.ip === ip ? { ...row, ...patch } : row)), "router");
}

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
  return NextResponse.json({ jobs: jobsFor(token), live: controlStatus(ip)?.enforced === true }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const session = sessionFromRequest(request);
  if (!session || (session.role !== "admin" && session.role !== "agent")) return NextResponse.json({ message: "Admin only." }, { status: 401 });
  let body = (await request.json().catch(() => ({}))) as {
    ip?: string;
    script?: string;
    action?: string;
    multiWanMode?: string;
    ispLinks?: IspLink[];
    username?: string;
    mac?: string;
    op?: string;
    name?: string;
    password?: string;
    group?: string;
  };
  const ip = (body.ip ?? "").slice(0, 200);
  if (session.role === "agent") {
    // Agents never send commands of their own: only these few, for their own router and customers.
    const allowed = agentRouterAction(session, body);
    if (!allowed) return NextResponse.json({ message: "You are not allowed to do this. Ask the business owner." }, { status: 403 });
    body = { ip, ...allowed };
  }
  const token = routerToken(ip);
  if (!token) return NextResponse.json({ message: "This router has no setup link yet, so it cannot receive commands." }, { status: 404 });
  if (routerLocked(ip)) return NextResponse.json({ message: ROUTER_UNPAID, unpaid: true }, { status: 402 });
  // Paid extras (Payment → Subscription). What already runs keeps running and goes on the bill.
  if (body.action === "multiwan" && body.multiWanMode && body.multiWanMode !== "Single WAN" && !mayUse(currentTenantId(), "balancing")) {
    return NextResponse.json({ message: "Load balancing is a one-time extra. Buy it under Payment, Plans.", extra: "balancing" }, { status: 402 });
  }
  if (body.action === "remote-winbox" && !mayUse(currentTenantId(), "remote")) {
    return NextResponse.json({ message: "Remote access is a one-time extra. Buy it under Payment, Plans.", extra: "remote" }, { status: 402 });
  }
  if (body.action === "multiwan") {
    noteBalancing(currentTenantId(), ip, body.multiWanMode);
    saveMultiWan(ip, body.multiWanMode, body.ispLinks);
  }
  if (body.action === "reset-defaults") resetRouterRecord(ip);
  if (body.action === "router-user") {
    const built = routerUserScript(body);
    if ("error" in built) return NextResponse.json({ message: built.error }, { status: 400 });
    const job = queueJob(token, built.script, session.email);
    if (built.adminPassword) markRouterRow(ip, { adminPasswordSetAt: new Date().toISOString() });
    addAudit({ type: "router-command", text: `${session.email} ${built.what} on router ${ip}`, tenantId: currentTenantId(), actor: session.email });
    return NextResponse.json({ job, live: controlStatus(ip)?.enforced === true });
  }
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
            winboxRelay: false,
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
      // Switched off: closed at once. Switched on again: its address works again at once.
      void syncWinboxRelay();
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
  // live = in contact right now, so the page does not go by an old saved status.
  return NextResponse.json({ job, live: controlStatus(ip)?.enforced === true });
}
