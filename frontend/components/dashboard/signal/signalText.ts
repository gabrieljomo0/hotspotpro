export type Distance = { about: number; from: number; to: number };
export type Strength = "strong" | "good" | "fair" | "weak";

/** The same limits as the server (backend/src/server/wifiSignal.ts). */
export const strengthOf = (exact: number): Strength => { const dbm = Math.round(exact); return dbm >= -60 ? "strong" : dbm >= -67 ? "good" : dbm >= -75 ? "fair" : "weak"; };
export const STRENGTH: Record<Strength, { label: string; color: string }> = {
  strong: { label: "Strong", color: "#15803d" },
  good: { label: "Good", color: "#65a30d" },
  fair: { label: "Fair", color: "#d97706" },
  weak: { label: "Weak", color: "#dc2626" },
};
export const dbmText = (n: number) => `${Math.round(n)} dBm`.replace("-", "−");
export const aboutText = (d: Distance) => `About ${d.about} m`;
export const rangeText = (d: Distance) => (d.from === d.to ? `${d.from} m` : `${d.from}–${d.to} m`);
export const DISTANCE_TIP =
  "Distance is worked out from the signal, not measured. Walls, a phone in a pocket or a weak phone make someone look farther than they are, so use it as a guide: the range beside it is where they most likely were.";
