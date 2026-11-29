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
