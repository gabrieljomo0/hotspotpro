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
export type Zone = "near" | "middle" | "far";
export const ZONES: { key: Zone; label: string; color: string }[] = [
  { key: "near", label: "Near (up to 10 m)", color: "#15803d" },
  { key: "middle", label: "Middle (11 to 25 m)", color: "#d97706" },
  { key: "far", label: "Far (over 25 m)", color: "#dc2626" },
];
export const MAP_TIP = "The signal shows how far a phone is, not in which direction, so the dots are only spread around the circle. A dot's colour is its signal strength.";
export const DROP_TIP = "A lost connection: the phone fell off the Wi-Fi and was back within 10 minutes. The router reports every half minute, so shorter breaks are not seen. Some phones also leave the Wi-Fi when their screen is off, so a few of these are normal. Counted from 26 Dec 2026.";
export const awayText = (seconds: number) => (seconds < 90 ? `${seconds} sec` : `${Math.round(seconds / 60)} min`);
export const timesText = (n: number) => (n === 0 ? "None" : n === 1 ? "1 time" : `${n} times`);
