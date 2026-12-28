/** A phone's location: degrees rounded to about a metre. */
export function readGps(v: unknown): { lat: number; lng: number; accuracy?: number } | undefined {
  const g = (v ?? {}) as { lat?: unknown; lng?: unknown; accuracy?: unknown };
  if (typeof g.lat !== "number" || typeof g.lng !== "number" || !(Math.abs(g.lat) <= 90 && Math.abs(g.lng) <= 180)) return undefined;
  const r = (n: number) => Math.round(n * 1e5) / 1e5;
  return { lat: r(g.lat), lng: r(g.lng), accuracy: typeof g.accuracy === "number" && g.accuracy >= 0 ? Math.min(100000, Math.round(g.accuracy)) : undefined };
}
