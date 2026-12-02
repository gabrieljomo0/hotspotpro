import { timingSafeEqual } from "node:crypto";
// Tiny per-visitor limiter for public endpoints (portal purchase, voucher check).
const hits = new Map<string, number[]>();
export function limited(key: string, max: number, windowMs: number) {
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= max) {
    hits.set(key, recent);
    return true;
  }
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 5000) for (const k of hits.keys()) { hits.delete(k); if (hits.size < 4000) break; }
  return false;
}
/**
 * The visitor's real address, for rate limits. With HOTSPOTPRO_PROXY_SECRET set, only the website (which
 * signs each request with that secret) may say who the visitor is; anyone calling the API directly is
 * counted by the address Fly saw, so a made-up X-Forwarded-For no longer gets around the limits.
 */
export function clientIp(request: Request) {
  const h = (name: string) => request.headers.get(name)?.split(",")[0]?.trim() || "";
  const secret = process.env.HOTSPOTPRO_PROXY_SECRET;
  if (secret) {
    const given = request.headers.get("x-hp-proxy") ?? "";
    if (given.length === secret.length && timingSafeEqual(Buffer.from(given), Buffer.from(secret))) {
      return h("x-hp-client-ip") || h("fly-client-ip") || "proxy";
    }
    return h("fly-client-ip") || h("x-forwarded-for") || "local";
  }
  return h("x-forwarded-for") || "local";
}

/** True when the request carries the website's valid proxy signature. */
export function proxiedThroughWebsite(request: Request) {
  const secret = process.env.HOTSPOTPRO_PROXY_SECRET;
  const given = request.headers.get("x-hp-proxy") ?? "";
  return !!secret && given.length === secret.length && timingSafeEqual(Buffer.from(given), Buffer.from(secret));
}
