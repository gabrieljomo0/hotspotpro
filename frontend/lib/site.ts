// The website's own address, for Google, shared links and the sitemap.
export const SITE_URL = "https://hotspotpro.jomolin.com";
export const SITE_TITLE = "Hotspot Pro (HotspotPro) | WiFi Hotspot Billing System";
export const SITE_ABOUT =
  "Hotspot Pro by Jomolin is a WiFi hotspot billing system for WiFi businesses. Sell WiFi vouchers, get paid by Mobile Money or card, and manage your MikroTik routers from your phone.";

/** Signed: this website itself asks, for many visitors, so the backend's guard does not take it for one busy stranger. */
export const fromWebsite = (): Record<string, string> => (process.env.HOTSPOTPRO_PROXY_SECRET ? { "x-hp-proxy": process.env.HOTSPOTPRO_PROXY_SECRET } : {});

const BACKEND = (process.env.HOTSPOTPRO_BACKEND_URL || "http://127.0.0.1:4000").replace(/\/+$/, "");

/** Something public from the backend, kept for a minute. Null when it is slow or away: the page still opens and asks for it itself. */
export async function fromBackend<T>(path: string): Promise<T | null> {
  try {
    const r = await fetch(`${BACKEND}${path}`, { headers: fromWebsite(), next: { revalidate: 60 }, signal: AbortSignal.timeout(3000) });
    return r.ok ? ((await r.json()) as T) : null;
  } catch {
    return null;
  }
}
