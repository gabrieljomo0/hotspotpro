import type { ActiveUser } from "../data/dashboard-data";

export function getUserId(user: ActiveUser) {
  // Server rows without a phone carry "—"; that must not make every such user share one id.
  const phone = user.phone && user.phone !== "—" ? user.phone : "";
  return phone || user.voucherUsername;
}

export function userActionHref(userId: string, action?: string) {
  const base = `/dashboards/active-users/${encodeURIComponent(userId)}`;
  // Advanced details now live on the one session page — there is no separate page.
  return action && action !== "advanced-details" ? `${base}/${action}` : base;
}

/**
 * A short customer ID for receipts and support calls, e.g. "HS-482913": the prefix from Main hotspot
 * settings plus six digits worked out from who the customer is (phone, else voucher), so the same
 * customer always gets the same ID without anything extra being stored.
 */
export function customerIdFor(user: ActiveUser, prefix: string | undefined) {
  const key = getUserId(user) || user.voucherUsername || "";
  let hash = 2166136261;
  for (let i = 0; i < key.length; i += 1) hash = Math.imul(hash ^ key.charCodeAt(i), 16777619) >>> 0;
  const clean = (prefix || "HS").replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 6) || "HS";
  return `${clean}-${String(hash % 1_000_000).padStart(6, "0")}`;
}
