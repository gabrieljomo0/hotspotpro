// Remote WinBox. Every router with remote access on has its own port on this server's public address
// (HOTSPOTPRO_RADIUS_HOST:<port>). The relay next to this server (cmd/winbox-relay) opens the router's
// Back-To-Home tunnel when somebody connects there, so nobody needs WireGuard on their PC.
//
// The relay is told the whole list each time it changes, and is checked every minute: it always follows
// what is saved, also after a restart of either.

import crypto from "node:crypto";
import { getState, listTenants, setState, winboxPortOf, withTenant } from "./store";

const CONTROL = (process.env.HOTSPOTPRO_WINBOX_RELAY_URL || "http://127.0.0.1:4091").replace(/\/+$/, "");
const CHECK_MS = Number(process.env.HOTSPOTPRO_WINBOX_RECHECK_MS || 60_000) || 60_000;

/** Where the relay takes orders (this server only). Also the way to devices behind a router: deviceDoor.ts. */
export const relayControl = () => CONTROL;

export function winboxRelayEnabled() {
  const flag = (process.env.HOTSPOTPRO_WINBOX_RELAY || "on").trim().toLowerCase();
  return flag !== "0" && flag !== "off" && flag !== "false" && flag !== "no";
}

/** The public address all routers share; "" when none is set. */
export function winboxRelayHost() {
  return ((process.env.HOTSPOTPRO_WINBOX_HOST || "").trim() || (process.env.HOTSPOTPRO_RADIUS_HOST || "").trim()).replace(/:\d+$/, "");
}

/** host:port for this router's WinBox, or "" when there is no public address. */
export function winboxRelayAddress(token: string) {
  const host = winboxRelayHost();
  const port = host && token ? winboxPortOf(token) : null;
  return port ? `${host}:${port}` : "";
}

export type RelayStatus = { ok: boolean; armed: boolean; routes: number; open?: number; lastPort?: number; error?: string };
export async function relayStatus(): Promise<RelayStatus> {
  if (!winboxRelayEnabled()) return { ok: false, armed: false, routes: 0, error: "relay off" };
  try {
    const res = await fetch(`${CONTROL}/health`, { signal: AbortSignal.timeout(2000) });
    if (!res.ok) return { ok: false, armed: false, routes: 0, error: `http ${res.status}` };
    const body = (await res.json()) as Partial<RelayStatus>;
    return { ok: !!body.ok, armed: !!body.armed, routes: Number(body.routes) || 0, open: body.open, lastPort: body.lastPort, error: body.error };
  } catch (error) {
    return { ok: false, armed: false, routes: 0, error: error instanceof Error ? error.message : "unreachable" };
  }
}

type Row = Record<string, unknown> & { provisioningToken?: string; wireguardConfig?: string | null; remoteAccessHold?: boolean; winboxAddress?: string; winboxReach?: string; winboxRelay?: boolean };
type Route = { port: number; token: string; config: string };
const hasTunnel = (r: Row | null): r is Row & { provisioningToken: string; wireguardConfig: string } =>
  !!r && !!r.provisioningToken && r.remoteAccessHold !== true && typeof r.wireguardConfig === "string" && r.wireguardConfig.includes("[Interface]");

/** Every router that can be reached now. Also puts each router's own address on its row. */
function collectRoutes(): Route[] {
  const out: Route[] = [];
  for (const tenant of listTenants()) {
    withTenant(tenant.id, () => {
      const value = getState("routers")?.value;
      if (!Array.isArray(value)) return;
      let changed = false;
      const next = (value as Row[]).map((row) => {
        if (!hasTunnel(row)) return row;
        const port = winboxPortOf(row.provisioningToken);
        if (!port) return row;
        out.push({ port, token: row.provisioningToken, config: row.wireguardConfig });
        const address = winboxRelayAddress(row.provisioningToken);
        // A router with its own public address is opened there, without the relay.
        const ownAddress = row.winboxReach === "direct" && !row.winboxRelay;
        if (!address || ownAddress || (row.winboxRelay && row.winboxAddress === address && row.winboxReach === "direct")) return row;
        changed = true;
        return { ...row, remoteAccessEnabled: true, winboxReach: "direct", winboxAddress: address, wireguardTunnelIp: null, winboxRelay: true };
      });
      if (changed) setState("routers", next, "router");
    });
  }
  return out;
}

let sent = "";
let running: Promise<boolean> | null = null;
let again = false;

/** Tell the relay which routers can be reached. True when it has them all. */
export function syncWinboxRelay(): Promise<boolean> {
  if (!winboxRelayEnabled()) return Promise.resolve(false);
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    let ok = false;
    do {
      again = false;
      ok = await syncOnce();
    } while (again);
    return ok;
  })().finally(() => { running = null; });
  return running;
}

async function syncOnce(): Promise<boolean> {
  const routes = collectRoutes();
  const body = JSON.stringify({ routes });
  const sum = crypto.createHash("sha1").update(body).digest("hex");
  if (sum === sent) {
    const status = await relayStatus();
    if (status.ok && status.routes === routes.length) return true;
  }
  try {
    const res = await fetch(`${CONTROL}/sync`, { method: "POST", headers: { "Content-Type": "application/json" }, body, signal: AbortSignal.timeout(15_000) });
    if (!res.ok) throw new Error(`http ${res.status}`);
    sent = sum;
    return true;
  } catch (error) {
    sent = "";
    console.warn("[winbox-relay] not updated:", error instanceof Error ? error.message : error);
    return false;
  }
}

/** At start-up, then every minute. */
export async function startWinboxRelay() {
  if (!winboxRelayEnabled()) return;
  setInterval(() => void syncWinboxRelay(), CHECK_MS).unref();
  await syncWinboxRelay();
}
