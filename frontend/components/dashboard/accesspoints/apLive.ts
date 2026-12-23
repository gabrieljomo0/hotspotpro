// Is an added access point (or any added device: point-to-point link, switch, camera) on or off right now?
// Two real sources, both from the router it is linked to, at every check-in:
//   - apStatus: the router pings the device's IP and reports whether it answered;
//   - neighbors: devices that announce themselves (MNDP / LLDP / CDP), matched by MAC or IP.
// When the router itself is offline nothing can be checked, so the state is "unknown", not "off".

import type { AccessPointDevice } from "@/components/dashboard/shared/types";
import { isLoginDevice } from "@/components/dashboard/routers/deviceBrands";
import type { RouterInfo } from "@/components/dashboard/data/dashboard-data";

export type ApLive = { state: "on" | "off" | "unknown"; lastSeenAt?: string; note: string };

const mac = (s: string | undefined) => String(s ?? "").toUpperCase().replace(/-/g, ":").trim();

export function ago(iso?: string) {
  if (!iso) return "";
  const ms = Date.now() - Date.parse(iso);
  if (!Number.isFinite(ms)) return "";
  const m = Math.round(ms / 60000);
  if (m < 2) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  return h < 48 ? `${h} h ago` : `${Math.round(h / 24)} days ago`;
}

export function apLive(ap: Pick<AccessPointDevice, "ipAddress" | "macAddress" | "routerIp">, routers: RouterInfo[]): ApLive {
  const router = ap.routerIp ? routers.find((r) => r.ip === ap.routerIp) : undefined;
  if (!router) return { state: "unknown", note: "Link it to a router to watch it" };
  if (isLoginDevice(router)) {
    // An access point on a gateway that never checks in is heard only when it asks HotspotPro RADIUS (a customer logs in
    // or its usage is sent, every few minutes while someone is online). Quiet is not proof it is off.
    const seen = router.apSeen?.[mac(ap.macAddress)];
    if (seen && Date.now() - Date.parse(seen) < 15 * 60_000) return { state: "on", lastSeenAt: seen, note: "Serving customers now" };
    return { state: "unknown", lastSeenAt: seen, note: seen ? `Last served a customer ${ago(seen)}` : "No customer has logged in through it yet" };
  }
  if (router.status !== "Online") return { state: "unknown", note: "Its router is offline" };
  const ip = (ap.ipAddress ?? "").trim();
  const ping = ip ? router.apStatus?.[ip] : undefined;
  const heard = (router.neighbors ?? []).find((n) => (ap.macAddress && mac(n.mac) === mac(ap.macAddress)) || (ip && n.address === ip));
  const seen = [ping?.lastSeenAt, heard?.lastSeenAt].filter(Boolean).sort().pop();
  if (ping?.online || heard?.online) return { state: "on", lastSeenAt: seen, note: "Answering now" };
  if (!ping && !heard) return { state: "unknown", note: ip ? "Waiting for the router's next check-in" : "Add its IP so the router can check it" };
  return { state: "off", lastSeenAt: seen, note: seen ? `Last seen ${ago(seen)}` : "Not answering" };
}
