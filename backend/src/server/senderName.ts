// The name customers see at the start of every text (voucher codes, notices, offers).
// Set in Settings -> SMS: one name for the business, and optionally a different one per site or per router.
// A router's own name wins, then its site's, then the business name, then the branding name.

import { getState } from "./store";

export type SenderNames = { business: string; sites: Record<string, string>; routers: Record<string, string> };

const clean = (v: unknown) => String(v ?? "").replace(/[\r\n]+/g, " ").trim().slice(0, 40);

export function senderNames(): SenderNames {
  const saved = (getState("senderNames")?.value ?? {}) as Partial<SenderNames>;
  const map = (m: unknown) =>
    Object.fromEntries(Object.entries((m && typeof m === "object" ? m : {}) as Record<string, unknown>).map(([k, v]) => [k, clean(v)]).filter(([, v]) => v));
  return { business: clean(saved.business), sites: map(saved.sites), routers: map(saved.routers) };
}

export type RouterPlace = { ip: string; name: string; siteId: string | null; siteName: string };

/** The router (by IP) with its site, from the business's saved routers and sites. */
export function routerPlace(ip: string | null | undefined): RouterPlace | null {
  if (!ip) return null;
  const routers = getState("routers")?.value;
  const sites = getState("businessLocations")?.value;
  const row = Array.isArray(routers) ? (routers as Record<string, unknown>[]).find((r) => r?.ip === ip) : undefined;
  const siteId = typeof row?.siteId === "string" ? row.siteId : null;
  const site = siteId && Array.isArray(sites) ? (sites as Record<string, unknown>[]).find((s) => s?.id === siteId) : undefined;
  return { ip, name: typeof row?.name === "string" ? row.name : ip, siteId, siteName: typeof site?.name === "string" ? site.name : "" };
}

/** The name to show a customer of this router. */
export function senderNameFor(routerIp: string | null | undefined): string {
  const names = senderNames();
  const place = routerPlace(routerIp);
  const brand = clean(((getState("branding")?.value ?? {}) as { businessName?: string }).businessName);
  return (place && names.routers[place.ip]) || (place?.siteId && names.sites[place.siteId]) || names.business || brand || "Your WiFi";
}
