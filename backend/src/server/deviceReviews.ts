// Ratings and reviews of networking equipment (/reviews and the landing page). Anyone with a HotspotPro account
// rates the devices they work with, 1 to 5 stars and why; the super admin reads each one before it is shown.

import crypto from "node:crypto";
import { publicPhotoOf, shopNames } from "./shop";
import { siteView } from "./siteSettings";
import { listAccounts, platformSettings, setPlatformSettings, type DeviceReviewRecord } from "./store";

const MAX = 5000;
export const REVIEW_MIN = 10, REVIEW_MAX = 800;
const text = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\u0000-\u0009\u000b-\u001f<>]/g, " ").replace(/ +/g, " ").trim().slice(0, max) : "");
const same = (device: string) => device.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const all = (): DeviceReviewRecord[] => platformSettings().deviceReviews ?? [];

export const listReviews = () => [...all()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
export const reviewsOpen = () => !!siteView().nav.reviews;

/** The name a review of this account is shown with. */
export function reviewerName(accountId: string): string {
  const a = listAccounts().find((x) => x.id === accountId);
  return text(a?.name, 60) || text(a?.businessName, 60) || "HotspotPro user";
}

/** One review of a device for each account: writing again replaces it, and it is read again before it shows. */
export function saveReview(accountId: string, input: Record<string, unknown>): { error: string } | { ok: true } {
  if (!reviewsOpen()) return { error: "Reviews are closed right now." };
  const typed = text(input.device, 80).replace(/\s+/g, " ");
  if (same(typed).length < 3) return { error: "Choose the device, or type its name." };
  // Written another way, but one of the shop's or already rated: the same device.
  const device = [...shopNames().map((p) => p.name), ...all().map((r) => r.device)].find((n) => same(n) === same(typed)) ?? typed;
  const stars = Number(input.stars);
  if (!Number.isInteger(stars) || stars < 1 || stars > 5) return { error: "Tap the stars to rate it, from 1 to 5." };
  const why = text(input.text, REVIEW_MAX);
  if (why.length < REVIEW_MIN) return { error: "Say in a few words why you rate it so." };
  const rest = all().filter((r) => !(r.accountId === accountId && same(r.device) === same(device)));
  if (rest.length >= MAX) return { error: "We can't take more reviews right now. Try again later." };
  const record: DeviceReviewRecord = {
    id: `rv_${crypto.randomBytes(5).toString("hex")}`, accountId, name: reviewerName(accountId), device, stars, text: why,
    status: "pending", createdAt: new Date().toISOString(),
  };
  setPlatformSettings({ deviceReviews: [...rest, record] });
  return { ok: true };
}

export function removeOwnReview(accountId: string, id: string) {
  const list = all();
  const next = list.filter((r) => !(r.id === id && r.accountId === accountId));
  if (next.length === list.length) return false;
  setPlatformSettings({ deviceReviews: next });
  return true;
}

export function decideReview(id: string, action: "approve" | "reject" | "remove") {
  const list = all();
  if (!list.some((r) => r.id === id)) return false;
  setPlatformSettings({
    deviceReviews: action === "remove"
      ? list.filter((r) => r.id !== id)
      : list.map((r) => (r.id === id ? { ...r, status: action === "approve" ? "approved" as const : "rejected" as const, decidedAt: new Date().toISOString() } : r)),
  });
  return true;
}

/** Every rated device, best first, with its reviews (approved ones only, no account ids). */
export function publicReviews() {
  if (!reviewsOpen()) return [];
  const certified = new Set((platformSettings().installerApps ?? []).filter((a) => a.status === "approved").map((a) => a.accountId));
  const byName = new Map(shopNames().map((p) => [same(p.name), p]));
  const groups = new Map<string, DeviceReviewRecord[]>();
  for (const r of listReviews()) if (r.status === "approved") groups.set(same(r.device), [...(groups.get(same(r.device)) ?? []), r]);
  return [...groups].map(([key, rows]) => {
    const item = byName.get(key);
    const sum = rows.reduce((n, r) => n + r.stars, 0);
    return {
      device: rows[0].device, category: item?.category ?? "", photoUrl: item ? publicPhotoOf(item) : undefined,
      count: rows.length, average: Math.round((sum / rows.length) * 10) / 10,
      // One single 5-star review does not beat a device many people rate well.
      rank: (sum + 6) / (rows.length + 2),
      reviews: rows.map((r) => ({ id: r.id, name: r.name, certified: certified.has(r.accountId), stars: r.stars, text: r.text, at: r.createdAt })),
    };
  }).sort((a, b) => b.rank - a.rank || b.count - a.count || a.device.localeCompare(b.device)).map(({ rank: _rank, ...d }) => d);
}
