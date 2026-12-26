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
  "Distance is worked out from the signal, not measured. Walls, a phone in a pocket or a weak phone make someone look farther than they are, so use it as a guide: the range beside it is where they most likely were. How far the Wi-Fi reaches is set for each access point on its router's Signal tab: the same weak signal is much farther away on a strong outdoor one than on a small indoor one.";
/** Metres an access point reaches (the same list as backend/src/server/wifiReach.ts). */
export const REACHES: [number, string][] = [[60, "About 60 m (indoor)"], [100, "100 m"], [150, "150 m"], [200, "200 m"], [300, "300 m (outdoor)"], [500, "500 m"], [1000, "1,000 m"]];
export type Zone = "near" | "middle" | "far" | "beyond";
export const zoneOf = (about: number): Zone => (about <= 10 ? "near" : about <= 25 ? "middle" : about <= 100 ? "far" : "beyond");
export const ZONES: { key: Zone; label: string; color: string }[] = [
  { key: "near", label: "Near (up to 10 m)", color: "#15803d" },
  { key: "middle", label: "Middle (11 to 25 m)", color: "#d97706" },
  { key: "far", label: "Far (26 to 100 m)", color: "#ea580c" },
  { key: "beyond", label: "Very far (over 100 m)", color: "#dc2626" },
];
export const MAP_TIP = "The signal shows how far a phone is, not in which direction, so the dots are only spread around the circle. A dot's colour is its signal strength.";
/** One phone on one router or access point that does not report its signal. */
export type Visit = { user: string; mac: string; router: string; ap: string; seconds: number; last: number; online: boolean; /** The access point, or the router itself. */ from: string; routerName: string };
export const VISIT_TIP = "Every access point can say who is connected to it. How strong the signal is, and so how far away the phone is, comes only from those that report it: MikroTik routers and access points do, most others keep it to themselves.";
export const DROP_TIP = "A lost connection: the phone fell off the Wi-Fi and was back within 10 minutes. The router reports every half minute, so shorter breaks are not seen. Some phones also leave the Wi-Fi when their screen is off, so a few of these are normal. Counted from 26 Dec 2026.";
export const awayText = (seconds: number) => (seconds < 90 ? `${seconds} sec` : `${Math.round(seconds / 60)} min`);
export const timesText = (n: number) => (n === 0 ? "None" : n === 1 ? "1 time" : `${n} times`);
