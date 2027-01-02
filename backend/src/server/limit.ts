import { timingSafeEqual } from "node:crypto";
import { isIPv6 } from "node:net";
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
  if (hits.size > 50_000) for (const k of hits.keys()) { hits.delete(k); if (hits.size < 40_000) break; }
  return false;
}

/** Already at the limit? Looks only; `limited` is what counts. */
export function atLimit(key: string, max: number, windowMs: number) {
  const now = Date.now();
  return (hits.get(key) ?? []).filter((t) => now - t < windowMs).length >= max;
}

/**
 * For the login page. All customers of one hotspot come from the same internet address, so a limit per address
 * would shut out a full shop. Each phone gets its own limit, and the address a much higher one.
 */
export function crowdLimited(kind: string, request: Request, phone: unknown, perPhone: number, perAddress: number, windowMs = 60_000) {
  const ip = clientIp(request);
  const who = typeof phone === "string" ? phone.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 40) : "";
  return (!!who && limited(`${kind}|${ip}|${who}`, perPhone, windowMs)) || limited(`${kind}|${ip}`, perAddress, windowMs);
}
/** One home or server gets billions of IPv6 addresses (its first four groups stay the same): they count as one. */
export function oneHome(ip: string) {
  if (!ip.includes(":") || !isIPv6(ip)) return ip;
  if (/^::ffff:\d+\.\d+\.\d+\.\d+$/i.test(ip)) return ip.slice(7);
  const [head, tail] = ip.toLowerCase().split("::");
  const a = head ? head.split(":") : [], b = tail ? tail.split(":") : [];
  const all = tail === undefined ? a : [...a, ...Array(Math.max(0, 8 - a.length - b.length)).fill("0"), ...b];
  return ip === "::1" ? ip : `${all.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, "")).join(":")}::/64`;
}
/**
 * The visitor's real address, for rate limits. With HOTSPOTPRO_PROXY_SECRET set, only the website (which
 * signs each request with that secret) may say who the visitor is; anyone calling the API directly is
 * counted by the address Fly saw, so a made-up X-Forwarded-For no longer gets around the limits.
 */
export function clientIp(request: { headers: { get(name: string): string | null } }) {
  const h = (name: string) => oneHome(request.headers.get(name)?.split(",")[0]?.trim() || "");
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
export function proxiedThroughWebsite(request: { headers: { get(name: string): string | null } }) {
  const secret = process.env.HOTSPOTPRO_PROXY_SECRET;
  const given = request.headers.get("x-hp-proxy") ?? "";
  return !!secret && given.length === secret.length && timingSafeEqual(Buffer.from(given), Buffer.from(secret));
}
