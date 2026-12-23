import { usePersistedState } from "./usePersistedState";
import { queueRouterAction } from "./queueRouterAction";

import type { AccessPointDevice, AccessPointStatus } from "../shared/types";

const initialAccessPoints: AccessPointDevice[] = [];

const IPV4 = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/;

/** AA:BB:CC:DD:EE:FF from aa-bb-cc-dd-ee-ff, aabb.ccdd.eeff or aabbccddeeff; null if it is not a MAC. */
export function normalizeMac(raw: string): string | null {
  const hex = raw.replace(/[^0-9a-f]/gi, "");
  if (hex.length !== 12 || /[^0-9a-f:\-. ]/i.test(raw.trim())) return null;
  return hex.toUpperCase().match(/../g)!.join(":");
}

/** Checks a device before it is saved. Returns the cleaned values, or the problem to show. */
export function checkAccessPoint(
  input: { name: string; macAddress: string; ipAddress: string },
  others: AccessPointDevice[],
  ipOptional = false,
): { mac: string; ip: string } | { error: string } {
  if (!input.name.trim()) return { error: "Give the access point a name." };
  const mac = normalizeMac(input.macAddress);
  if (!mac) return { error: "That MAC address is not valid. It looks like AA:BB:CC:DD:EE:FF." };
  const ip = input.ipAddress.trim();
  if (!(ipOptional && !ip) && !IPV4.test(ip)) return { error: "That IP address is not valid. It looks like 192.168.88.20." };
  const sameMac = others.find((a) => normalizeMac(a.macAddress) === mac);
  if (sameMac) return { error: `"${sameMac.name}" already has this MAC address.` };
  const sameIp = ip && others.find((a) => a.ipAddress.trim() === ip);
  if (sameIp) return { error: `"${sameIp.name}" already uses this IP address.` };
  return { mac, ip };
}

export function useAccessPointState(
  showToast: (message: string) => void,
  logActivity: (category: "Router" | "Settings", message: string) => void,
) {
  // Persisted so APs survive refresh and sync across admin sessions.
  const [accessPoints, setAccessPoints] = usePersistedState<AccessPointDevice[]>("accessPoints", initialAccessPoints);

  function findAccessPoint(id: string) {
    return accessPoints.find((ap) => ap.id === id);
  }

  function applyApOnRouter(routerIp: string | null | undefined) {
    if (!routerIp) return;
    // Keep the router's radios on the hotspot bridge so customers on APs/WiFi hit the captive portal.
    queueRouterAction(routerIp, "wifi");
  }

  function addAccessPoint(input: {
    name: string;
    macAddress: string;
    ipAddress: string;
    model: string;
    siteId: string | null;
    routerIp: string | null;
    kind?: "ap" | "router";
    /** Linked to a virtual gateway: there is no router to send commands to. */
    onCloud?: boolean;
    /** Its router does not check devices by IP address, so none is needed. */
    ipOptional?: boolean;
  }) {
    const checked = checkAccessPoint(input, accessPoints, input.ipOptional);
    if ("error" in checked) {
      showToast(checked.error);
      return null;
    }
    const newAccessPoint: AccessPointDevice = {
      id: `ap-${Date.now()}`,
      name: input.name.trim(),
      macAddress: checked.mac,
      ipAddress: checked.ip,
      model: input.model,
      siteId: input.siteId,
      routerIp: input.routerIp,
      ...(input.kind === "router" ? { kind: "router" as const } : {}),
      status: "Offline",
      clients: 0,
      createdAt: new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }),
    };
    setAccessPoints((current) => [newAccessPoint, ...current]);
    if (!input.onCloud) applyApOnRouter(input.routerIp);
    showToast(
      input.onCloud
        ? `"${input.name}" added to the virtual gateway. It shows as serving once a customer logs in through it.`
        : input.routerIp
        ? `"${input.name}" added. Its router will start checking it within a minute.`
        : `"${input.name}" added. Link it to a router so its on/off can be checked.`,
    );
    logActivity("Router", `Added ${input.kind === "router" ? "router" : "access point"} "${input.name}".`);
    return newAccessPoint;
  }

  function updateAccessPoint(
    id: string,
    updates: Partial<Pick<AccessPointDevice, "name" | "macAddress" | "ipAddress" | "model" | "siteId" | "routerIp">>,
    ipOptional = false,
  ) {
    const previous = accessPoints.find((a) => a.id === id);
    if (!previous) return false;
    const merged = { ...previous, ...updates };
    const checked = checkAccessPoint(merged, accessPoints.filter((a) => a.id !== id), ipOptional);
    if ("error" in checked) {
      showToast(checked.error);
      return false;
    }
    const clean = { ...updates, name: merged.name.trim(), macAddress: checked.mac, ipAddress: checked.ip };
    setAccessPoints((current) => current.map((ap) => (ap.id === id ? { ...ap, ...clean } : ap)));
    const nextRouter = updates.routerIp !== undefined ? updates.routerIp : previous?.routerIp;
    applyApOnRouter(nextRouter);
    if (previous?.routerIp && updates.routerIp && updates.routerIp !== previous.routerIp) {
      applyApOnRouter(previous.routerIp);
    }
    showToast(`"${previous?.name ?? "Access point"}" updated.`);
    logActivity("Router", `Updated access point "${previous?.name ?? id}".`);
    return true;
  }

  function deleteAccessPoint(id: string) {
    const ap = accessPoints.find((a) => a.id === id);
    setAccessPoints((current) => current.filter((a) => a.id !== id));
    showToast(`"${ap?.name ?? "Access point"}" removed.`);
    logActivity("Router", `Removed access point "${ap?.name ?? id}".`);
  }

  function setAccessPointStatus(id: string, status: AccessPointStatus) {
    setAccessPoints((current) => current.map((ap) => (ap.id === id ? { ...ap, status } : ap)));
  }

  return {
    accessPoints,
    findAccessPoint,
    addAccessPoint,
    updateAccessPoint,
    deleteAccessPoint,
    setAccessPointStatus,
  };
}
