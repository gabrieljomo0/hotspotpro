"use client";

// Which parts of the dashboard show: all of them for the business, and for an agent what their permissions allow.

import { settingsOf } from "../agents/agentSettings";
import { usePortal } from "@/components/shared/portalView";

export function useAgentSees() {
  const portal = usePortal();
  if (!portal) return { users: true, sales: true, vouchers: true, routers: true };
  const { agent, can } = portal;
  return {
    // Their own figures are on for every agent until the owner turns them off.
    users: agent.permissions["dashboard.viewOwnKpis"] !== "Denied" || can("users.view", "users.viewSessions"),
    sales: can("sales.viewOwn"),
    vouchers: can("voucher.view"),
    routers: agent.isDefault || settingsOf(agent).allowViewAssignedRouters,
  };
}
