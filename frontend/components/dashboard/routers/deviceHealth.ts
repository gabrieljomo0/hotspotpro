// How healthy a router or access point is right now, as one light and the reasons behind it:
//   good    green  — in contact and nothing to fix: data is flowing
//   warning yellow — working, but something is starting to go wrong and needs a look soon
//   problem red    — not working: offline, not answering, or an error
//   off     grey   — turned off by you, or nothing can be checked right now
// Everything here comes from what the router reports at its check-ins (every 30 seconds).

import type { RouterInfo } from "@/components/dashboard/data/dashboard-data";
import type { AccessPointDevice } from "@/components/dashboard/shared/types";
import { apLive, ago, type ApLive } from "@/components/dashboard/accesspoints/apLive";
import { isLoginDevice } from "./deviceBrands";
import type { LiveStatus } from "./routerLiveStatus";

export type HealthLevel = "good" | "warning" | "problem" | "off";
export type Health = { level: HealthLevel; label: string; reasons: string[] };

export const HEALTH_COLOR: Record<HealthLevel, string> = {
  good: "#16a34a",
  warning: "#f59e0b",
  problem: "#dc2626",
  off: "#9ca3af",
};

/** Busy CPU / memory: above these the router is slow for customers. */
const CPU_WARN = 85;
const MEMORY_WARN = 90;

/** Times the router lost contact in the last 24 hours (from its outage log). */
function dropsToday(router: RouterInfo, nowMs: number): number {
  // The router row carries its own list of { from, to } times it was out of contact.
  const log = (router as { outageLog?: unknown }).outageLog;
  if (!Array.isArray(log)) return 0;
  return log.filter((o: { from?: string }) => {
    const t = Date.parse(o?.from ?? "");
    return Number.isFinite(t) && nowMs - t < 24 * 3_600_000;
  }).length;
}

export function routerHealth(
  router: RouterInfo,
  live: LiveStatus,
  accessPoints: AccessPointDevice[] = [],
  routers: RouterInfo[] = [],
  nowMs = Date.now(),
): Health {
  if (live === "Disabled") return { level: "off", label: "Turned off", reasons: ["You turned this router off in HotspotPro."] };
  if (router.provisioningStatus && router.provisioningStatus !== "Provisioned") {
    return { level: "off", label: "Not set up yet", reasons: [isLoginDevice(router) ? "Finish its setup, then sign in through it with one voucher." : "Finish the setup so the router can check in."] };
  }
  if (live === "Offline" && isLoginDevice(router) && !router.disconnected) {
    return { level: "off", label: "Quiet", reasons: [`${router.lastActiveAt ? `Last customer ${ago(router.lastActiveAt)}. ` : ""}This device does not say whether it is off or just has no customers.`] };
  }
  if (live === "Offline") {
    const reasons = router.disconnected
      ? ["You disconnected it: its internet is cut until you reconnect it."]
      : ["HotspotPro cannot reach it. Check its power, then the internet cable into its internet port."];
    if (router.lastError) reasons.push(router.lastError);
    return { level: "problem", label: "Offline", reasons };
  }
  const problems: string[] = [];
  const warnings: string[] = [];
  if (router.lastError) problems.push(router.lastError);
  const mine = accessPoints.filter((ap) => ap.routerIp === router.ip);
  const off = mine.filter((ap) => apLive(ap, routers.length ? routers : [router]).state === "off");
  if (off.length) warnings.push(`${off.length} access point${off.length === 1 ? " is" : "s are"} not answering: ${off.map((ap) => ap.name).join(", ")}.`);
  if (Number(router.cpu) >= CPU_WARN) warnings.push(`CPU is busy at ${router.cpu}%: customers may find the internet slow.`);
  if (Number(router.memory) >= MEMORY_WARN) warnings.push(`Memory is almost full (${router.memory}%). A restart usually clears it.`);
  const drops = dropsToday(router, nowMs);
  if (drops >= 2) warnings.push(`Lost contact ${drops} times in the last 24 hours: check its power and internet line.`);
  if (problems.length) return { level: "problem", label: "Problem", reasons: [...problems, ...warnings] };
  if (warnings.length) return { level: "warning", label: "Needs attention", reasons: warnings };
  return { level: "good", label: "Working", reasons: [isLoginDevice(router) ? "Customers are using it." : "In contact and data is flowing."] };
}

/** One added access point's light, from what its router reports. */
export function apHealth(ap: AccessPointDevice, routers: RouterInfo[], st: ApLive = apLive(ap, routers)): Health {
  if (st.state === "on") return { level: "good", label: "On", reasons: [st.lastSeenAt ? `Answering, last checked ${ago(st.lastSeenAt)}.` : "Answering now."] };
  if (st.state === "off") {
    return {
      level: "problem",
      label: "Off",
      reasons: [`${st.note}. Check that it has power and that its cable into the router or switch is plugged in.`],
    };
  }
  return { level: "off", label: "Not checked", reasons: [st.note] };
}

/** A device the router hears by itself (neighbour list). */
export function neighborHealth(n: { online: boolean; lastSeenAt: string }, routerOnline: boolean): Health {
  if (!routerOnline) return { level: "off", label: "Not checked", reasons: ["Its router is offline."] };
  if (n.online) return { level: "good", label: "Connected", reasons: ["Heard at the router's last check-in."] };
  return { level: "problem", label: "Off", reasons: [`Last heard ${ago(n.lastSeenAt)}. Check its power and cable.`] };
}

/** The model of an added access point: what you typed, else what the router hears it announce. */
export function apModel(ap: Pick<AccessPointDevice, "model" | "macAddress" | "ipAddress" | "routerIp">, routers: RouterInfo[]): string {
  if (ap.model?.trim()) return ap.model.trim();
  const router = routers.find((r) => r.ip === ap.routerIp);
  const mac = (s?: string) => String(s ?? "").toUpperCase().replace(/-/g, ":").trim();
  const heard = (router?.neighbors ?? []).find((n) => (ap.macAddress && mac(n.mac) === mac(ap.macAddress)) || (ap.ipAddress && n.address === ap.ipAddress.trim()));
  return heard?.board || heard?.platform || "";
}
