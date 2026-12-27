// Virtual Gateway helpers shared by its pages.
import type { RouterInfo, VgBrand, VgDevice } from "@/components/dashboard/data/dashboard-data";
import type { AccessPointDevice } from "@/components/dashboard/shared/types";
import { ago } from "@/components/dashboard/accesspoints/apLive";

export type { VgBrand, VgDevice };

/** The brands a virtual gateway takes, in the order they are offered. */
export const VG_BRANDS: Record<VgBrand, { label: string; hint: string }> = {
  omada: { label: "TP-Link Omada", hint: "EAP access points with an Omada controller" },
  eap: { label: "TP-Link EAP alone", hint: "One EAP access point with no controller" },
  ruijie: { label: "Ruijie / Reyee", hint: "Access points and routers managed in Ruijie Cloud" },
  cudy: { label: "Cudy", hint: "Cudy routers and access points with a Captive Portal page" },
  mikrotik: { label: "MikroTik AP", hint: "A cAP, wAP or hAP used as an access point, with its hotspot asking HotspotPro" },
  unifi: { label: "Ubiquiti UniFi", hint: "UniFi access points with the UniFi hotspot set to RADIUS" },
  grandstream: { label: "Grandstream", hint: "GWN access points with a captive portal" },
  openwrt: { label: "OpenWrt", hint: "Any router or access point running OpenWrt with CoovaChilli" },
  other: { label: "Other brand", hint: "Any device whose captive portal takes an external page and RADIUS" },
};
export const VG_BRAND_ORDER = Object.keys(VG_BRANDS) as VgBrand[];

/** Set up on the device itself, one by one, so each can send an ID of its own. The others share one setting in a controller. */
const ONE_BY_ONE = new Set<VgBrand>(["cudy", "openwrt", "eap"]);
/** The NAS ID to type in: a device's own where it has its own settings (the server knows it by that), else the gateway's name. */
export const nasIdOf = (gateway: RouterInfo, device?: (VgDevice & { legacy?: boolean }) | null) =>
  device && !device.legacy && ONE_BY_ONE.has(device.brand) ? device.id : gateway.name;

export const isVirtualGateway = (r: RouterInfo) => r.vendor === "Cloud";

/**
 * The gateway's devices: the ones plugged in on its page, plus access points that were linked to it
 * from the Access Points page before devices were kept on the gateway (they keep working).
 */
export function gatewayDevices(gateway: RouterInfo, accessPoints: AccessPointDevice[]): (VgDevice & { legacy?: boolean })[] {
  const own = gateway.vgDevices ?? [];
  const macs = new Set(own.map((d) => d.macAddress));
  const legacy = accessPoints
    .filter((ap) => ap.routerIp === gateway.ip && !macs.has(ap.macAddress))
    .map((ap) => ({
      id: ap.id,
      name: ap.name,
      brand: (gateway.cloudBrand ?? "other") as VgBrand,
      kind: ap.kind === "router" ? ("router" as const) : ("ap" as const),
      macAddress: ap.macAddress,
      model: ap.model,
      addedAt: ap.createdAt,
      legacy: true,
    }));
  return [...own, ...legacy];
}

const SERVING_MS = 15 * 60_000;
const ACTIVE_MS = 30 * 60_000;

export type DeviceState = "serving" | "quiet" | "waiting";

/** From real logins only: serving = a customer logged in or used data through it in the last 15 minutes. */
export function deviceState(gateway: RouterInfo, mac: string): { state: DeviceState; note: string } {
  const seen = gateway.apSeen?.[mac];
  if (!seen) return { state: "waiting", note: "No customer has logged in through it yet" };
  if (Date.now() - Date.parse(seen) < SERVING_MS) return { state: "serving", note: `Serving customers · last seen ${ago(seen)}` };
  return { state: "quiet", note: `Connected before · last customer ${ago(seen)}` };
}

/** Active = a customer used it in the last 30 minutes. Quiet is not "off": it may just have no customers. */
export function gatewayActivity(r: RouterInfo): { active: boolean; label: string } {
  const last = [r.lastActiveAt, r.lastPortalAt].filter(Boolean).sort().pop();
  if (!last) return { active: false, label: "Waiting for the first customer" };
  const active = Date.now() - Date.parse(last) < ACTIVE_MS;
  return { active, label: active ? `Active ${ago(last)}` : `Last customer ${ago(last)}` };
}

export function randomSecret(length = 16) {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => "abcdefghjkmnpqrstuvwxyz23456789"[b % 31]).join("");
}

export const newDeviceId = () => `vg-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
export const nowIso = () => new Date().toISOString();
