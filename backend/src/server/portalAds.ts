// Adverts on a business's own captive portal (Settings → Adverts). The owner writes them once and they show on
// all their routers, or the ones they pick. Adverts of HotspotPro (Super admin → Greetings & notices, kind "Advert")
// show on their portal only after the owner accepts them there.

import crypto from "node:crypto";
import { featureOn } from "./features";
import { getState, setState, tenantData } from "./store";
import { DATA_IMAGE, MAX_DATA_IMAGE } from "./siteSettings";

export type PortalAd = {
  id: string;
  text: string;
  /** JPEG data URL, or empty. */
  image: string;
  on: boolean;
  /** Last day it shows (YYYY-MM-DD). Empty: until switched off. */
  until?: string;
  /** Routers (ip) it shows on. Empty: all of them. */
  routers: string[];
};
type Saved = { ads: PortalAd[]; platform: { at: string; by: string } | null };

export const MAX_ADS = 5;
const KEY = "portalAds";

function read(value: unknown): Saved {
  const v = (value ?? {}) as Partial<Saved>;
  return { ads: Array.isArray(v.ads) ? v.ads : [], platform: v.platform ?? null };
}
export const portalAds = () => read(getState(KEY)?.value);

const words = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "");

export function savePortalAds(input: unknown, by: string): { error: string } | { ok: true } {
  if (!Array.isArray(input)) return { error: "Nothing to save." };
  if (input.length > MAX_ADS) return { error: `Up to ${MAX_ADS} adverts.` };
  const before = portalAds();
  const known = new Set((Array.isArray(getState("routers")?.value) ? (getState("routers")!.value as { ip?: string }[]) : []).map((r) => r?.ip));
  const ads: PortalAd[] = [];
  for (const raw of input as Record<string, unknown>[]) {
    const text = words(raw?.text, 160);
    const image = typeof raw?.image === "string" ? raw.image : "";
    if (image && !DATA_IMAGE.test(image)) return { error: "That picture could not be read. Use a JPG or PNG." };
    if (image.length > MAX_DATA_IMAGE) return { error: "The picture is too big. Try a smaller one." };
    if (!text && !image) return { error: "An advert needs words or a picture." };
    const until = typeof raw.until === "string" && raw.until ? raw.until : undefined;
    if (until && (!/^\d{4}-\d{2}-\d{2}$/.test(until) || Number.isNaN(Date.parse(until)))) return { error: "That last day is not a date." };
    const asked = Array.isArray(raw.routers) ? [...new Set(raw.routers.filter((r): r is string => typeof r === "string"))] : [];
    const routers = asked.filter((r) => known.has(r));
    // The routers it was for are gone: it must not suddenly show on all the others.
    if (asked.length && !routers.length) return { error: "The routers picked for an advert are not there any more. Pick again." };
    const id = typeof raw.id === "string" && before.ads.some((a) => a.id === raw.id) && !ads.some((a) => a.id === raw.id) ? raw.id : `ad_${crypto.randomBytes(5).toString("hex")}`;
    ads.push({ id, text, image, on: raw.on !== false, until, routers });
  }
  setState(KEY, { ...before, ads }, by);
  return { ok: true };
}

/** The owner's yes or no to HotspotPro's adverts on their portal. */
export function acceptPlatformAds(on: boolean, by: string) {
  setState(KEY, { ...portalAds(), platform: on ? { at: new Date().toISOString(), by } : null }, by);
}

/** Did this business accept HotspotPro's adverts? No unless the owner said yes. */
export const acceptsPlatformAds = (tenantId: string | null | undefined): boolean =>
  !!tenantId && !!read(tenantData(tenantId)?.state?.[KEY]?.value).platform;

/** The business's own adverts showing now on this router. */
export function adsOn(routerIp: string | null | undefined, today = new Date().toISOString().slice(0, 10)): PortalAd[] {
  if (!featureOn("portal-ads")) return [];
  return portalAds().ads.filter((a) => a.on && (!a.until || a.until >= today) && (!a.routers.length || (!!routerIp && a.routers.includes(routerIp))));
}
