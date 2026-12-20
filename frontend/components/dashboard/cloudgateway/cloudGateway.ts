// Cloud Gateway helpers shared by its pages.
import type { RouterInfo } from "@/components/dashboard/data/dashboard-data";
import { ago } from "@/components/dashboard/accesspoints/apLive";

export type CloudBrand = "omada" | "openwrt" | "other";

export const CLOUD_BRANDS: Record<CloudBrand, { label: string; short: string; hint: string }> = {
  omada: { label: "TP-Link Omada", short: "Omada", hint: "EAP access points with an Omada controller (software, hardware OC or cloud)" },
  openwrt: { label: "OpenWrt (CoovaChilli)", short: "OpenWrt", hint: "Any router or access point running OpenWrt with CoovaChilli" },
  other: { label: "Other brand", short: "Other", hint: "Grandstream, Cudy, Tanaza and others with an external portal and RADIUS" },
};

export const isCloudGateway = (r: RouterInfo) => r.vendor === "Cloud";

const ACTIVE_MS = 30 * 60_000;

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
