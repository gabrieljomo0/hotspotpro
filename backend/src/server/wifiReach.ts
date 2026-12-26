// How far each Wi-Fi reaches, as the business set it ("wifiReach": "router ip|access point" → metres; the access point
// is "" for the router's own Wi-Fi). A signal says nothing about it: the same weak signal is 60 m from a small indoor
// access point and 300 m from one on a mast.

import { getState, setState } from "./store";

export const REACHES = [60, 100, 150, 200, 300, 500, 1000] as const;
/** Not set: an ordinary indoor access point. */
export const USUAL_REACH = 60;
export type ReachOf = (routerIp: string, ap: string) => number | undefined;

const all = (): Record<string, number> => { const v = getState("wifiReach")?.value; return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, number>) : {}; };
/** Of the business it is called in, read once. */
export function reaches(): ReachOf {
  const set = all();
  return (ip, ap) => set[`${ip}|${ap}`];
}
export function setReach(routerIp: string, ap: string, metres: number) {
  const next = { ...all(), [`${routerIp}|${ap}`]: metres };
  if (metres === USUAL_REACH) delete next[`${routerIp}|${ap}`];
  setState("wifiReach", next, "server");
}
