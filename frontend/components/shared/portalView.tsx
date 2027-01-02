"use client";

// The business pages are also the agent's pages. Inside an agent's dashboard this says whose it is, what they may do and
// where each /dashboards link goes there. On the business side it is empty: everything is allowed and links stay as they are.

import { createContext, useCallback, useContext } from "react";

import type { ActiveUser } from "@/components/dashboard/data/dashboard-data";
import type { AgentProfile } from "@/components/dashboard/shared/types";

export type PortalView = {
  agent: AgentProfile;
  /** /agent-portal/<id> */
  base: string;
  /** Any one of these permissions is enough. */
  can: (...permissions: string[]) => boolean;
  /** The business's own agent account: the customers on vouchers made on the business side, which are not in its lists. */
  businessUsers?: ActiveUser[];
};

export const PortalContext = createContext<PortalView | null>(null);

/** The agent whose dashboard this is; null on the business side. */
export const usePortal = () => useContext(PortalContext);

/** May this person see or do it? The business side: always. */
export function useCan() {
  const portal = usePortal();
  return useCallback((...permissions: string[]) => (portal ? portal.can(...permissions) : true), [portal]);
}

// Longest first: the first that fits wins.
const PLACES: Array<[from: string, to: string]> = [
  ["/dashboards/revenue/reports", "/reports"],
  ["/dashboards/revenue", "/sales"],
  ["/dashboards/active-users", "/users"],
  ["/dashboards/active-sessions", "/users"],
  ["/dashboards/users", "/users"],
  ["/dashboards/vouchers", "/vouchers"],
  ["/dashboards/packages", "/packages"],
  ["/dashboards/messages", "/messages"],
  ["/dashboards/support", "/support"],
  ["/dashboards/account", "/profile"],
];
/** Under a place above, but the owner's only. */
const OWNER_ONLY = ["/dashboards/revenue/router-agent-breakdown", "/dashboards/vouchers/bulk-assign", "/dashboards/users/pppoe", "/dashboards/users/ip-bindings"];

const under = (path: string, place: string) => path === place || path.startsWith(`${place}/`);

/** Where a business link goes in this agent's dashboard; null when it is a page only the owner has. */
export function portalHref(href: string, portal: PortalView | null): string | null {
  if (!portal || !href.startsWith("/dashboards")) return href;
  const cut = href.search(/[?#]/);
  const path = cut < 0 ? href : href.slice(0, cut);
  const rest = cut < 0 ? "" : href.slice(cut);
  if (path === "/dashboards") return portal.base + rest;
  if (OWNER_ONLY.some((place) => under(path, place))) return null;
  const place = PLACES.find(([from]) => under(path, from));
  return place ? `${portal.base}${place[1]}${path.slice(place[0].length)}${rest}` : null;
}

export function useAppHref() {
  const portal = usePortal();
  return useCallback((href: string) => portalHref(href, portal), [portal]);
}
