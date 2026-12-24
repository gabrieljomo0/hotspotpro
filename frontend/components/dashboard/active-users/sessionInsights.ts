// Shared logic for the Active Users section: which router a user is on,
// their connection status, and the usage/device figures shown on the
// session page. Kept in one place so the router summary cards, the users
// table and the session details page can never disagree with each other.

import { dataText, MB } from "@/lib/dataSize";
import type { ActiveUser, RouterInfo } from "../data/dashboard-data";
import { hashString } from "./advanced-details/helpers";
import { getUserId } from "./userLinks";

/** When the voucher ends, as "25 Dec 2026, 12:02". The server sends "2026-12-25 12:02" (UTC). */
export function endsText(expiresAt: string): string {
  const m = /^(\d{4}-\d\d-\d\d)[ T](\d\d:\d\d)$/.exec(expiresAt ?? "");
  return m ? new Date(`${m[1]}T${m[2]}:00Z`).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : expiresAt;
}

/** away: logged in, but the device is off Wi-Fi right now (the router reports it every 2s). */
export type ConnectionState = { paused: boolean; disconnected: boolean; blocked: boolean; away?: boolean; /** Why it is away: the device left the Wi-Fi (not a router that went quiet). */ outOfRange?: boolean };
export type ConnectionStatus = "Online" | "Offline" | "Paused" | "Disconnected" | "Blocked";

export function connectionStatus(state: ConnectionState): ConnectionStatus {
  if (state.blocked) return "Blocked";
  if (state.disconnected) return "Disconnected";
  if (state.paused) return "Paused";
  if (state.away) return "Offline";
  return "Online";
}

/** Prefer the router IP reported by RADIUS / check-in; hash only as last-resort fallback. */
export function routerForUser(
  userOrId: ActiveUser | string,
  routers: RouterInfo[],
): RouterInfo | null {
  if (routers.length === 0) return null;
  if (typeof userOrId !== "string") {
    const ip = (userOrId.routerIp || "").trim();
    if (ip) {
      const match = routers.find((r) => r.ip === ip);
      if (match) return match;
    }
  }
  const id = typeof userOrId === "string" ? userOrId : getUserId(userOrId);
  return routers[hashString(id) % routers.length] ?? null;
}

export function routerIsUp(router: RouterInfo) {
  return router.status === "Online";
}

export type RouterSessionSummary = {
  router: RouterInfo;
  up: boolean;
  active: number;
};

export function summariseRouters(
  users: ActiveUser[],
  routers: RouterInfo[],
  getState: (userId: string) => ConnectionState,
): { perRouter: RouterSessionSummary[]; totalActive: number; upCount: number; downCount: number } {
  const perRouter = routers.map((router) => {
    const up = routerIsUp(router);
    const active = up
      ? users.filter((user) => {
          const id = getUserId(user);
          return routerForUser(user, routers)?.ip === router.ip && connectionStatus(getState(id)) === "Online";
        }).length
      : 0;
    return { router, up, active };
  });
  const upCount = perRouter.filter((entry) => entry.up).length;
  return {
    perRouter,
    totalActive: perRouter.reduce((sum, entry) => sum + entry.active, 0),
    upCount,
    downCount: perRouter.length - upCount,
  };
}

export function parseDataToMb(value: string): number {
  const match = value.replace(/,/g, "").match(/([\d.]+)\s*(TB|GB|MB|KB|B)?/i);
  if (!match) return 0;
  const amount = parseFloat(match[1]);
  switch ((match[2] ?? "MB").toUpperCase()) {
    case "TB":
      return amount * 1_000_000;
    case "GB":
      return amount * 1000;
    case "KB":
      return amount / 1000;
    case "B":
      return amount / 1_000_000;
    default:
      return amount;
  }
}

export function formatMb(mb: number): string {
  return dataText(mb * MB);
}

export function dataUsedPercent(user: ActiveUser): number | null {
  const used = parseDataToMb(user.dataUsed);
  if (!/\d/.test(user.dataLeft)) return null;
  const left = parseDataToMb(user.dataLeft);
  const total = used + left;
  if (total <= 0) return null;
  return Math.min(100, Math.round((used / total) * 100));
}

/**
 * Download / upload exactly as the router reported them (RADIUS accounting). Before the first report
 * only the total is known, so both directions read null rather than a guess.
 */
export function usageSplit(user: ActiveUser) {
  const known = typeof user.bytesDown === "number" && typeof user.bytesUp === "number";
  if (known) {
    const downMb = (user.bytesDown as number) / MB;
    const upMb = (user.bytesUp as number) / MB;
    return { totalMb: downMb + upMb, downMb, upMb, known: true };
  }
  return { totalMb: parseDataToMb(user.dataUsed), downMb: null, upMb: null, known: false };
}

/** The device as the router saw it: its MAC and the IP it was given. Nothing made up. */
export function sessionDevice(user: ActiveUser) {
  return {
    type: user.deviceType ?? "Device",
    name: user.deviceType ?? "Device",
    mac: user.macAddress || "Not reported yet",
    ip: user.ipAddress || "Not reported yet",
  };
}

export function windowFactor(window: "today" | "7days") {
  void window;
  return 1;
}
