// Whether someone on the map has internet, and whether they paid for it.

import type { MapPerson } from "./layout";

export type Access = "paid" | "free" | "signed" | "none" | "blocked";
export const ACCESS: Record<Access, { label: string; color: string; about: string }> = {
  paid: { label: "Paid", color: "#16a34a", about: "Signed in with a voucher that was sold." },
  free: { label: "Free", color: "#2563eb", about: "Signed in with a free voucher: a giveaway, a reward or a free trial." },
  signed: { label: "Signed in", color: "#16a34a", about: "Signed in, but with a code that is not in your voucher list, so it is not known if it was paid." },
  none: { label: "No internet", color: "#94a3b8", about: "Connected to the Wi-Fi but not signed in, so there is no internet yet." },
  blocked: { label: "Blocked", color: "#dc2626", about: "You blocked this device in IP Binding." },
};
export function accessOf(p: MapPerson): Access {
  if (p.user) return p.pay ?? "signed";
  return p.bound ? (p.bound.type === "blocked" ? "blocked" : "free") : "none";
}
export const accessAbout = (p: MapPerson) => (!p.user && p.bound?.type === "bypassed" ? "Free internet without logging in: you let it through in IP Binding." : ACCESS[accessOf(p)].about);

/** How many of each, only those that are there. */
export const accessCounts = (people: MapPerson[]) => (Object.keys(ACCESS) as Access[]).map((k) => ({ k, n: people.filter((p) => accessOf(p) === k).length })).filter((x) => x.n);
/** "9 paid, 2 free, 1 no internet" */
export const accessText = (people: MapPerson[]) => accessCounts(people).map(({ k, n }) => `${n} ${ACCESS[k].label.toLowerCase()}`).join(", ");
