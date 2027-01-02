"use client";

// Everything inside an agent's dashboard: the business's own pages, given only this agent's part of the business
// (their vouchers, customers, sales, packages and routers), and what their permissions allow.

import { useCallback, useContext, useMemo, type ReactNode } from "react";

import { AgentUserRoutes } from "@/components/dashboard/active-users/userRoutes";
import { agentsOf, sellingRouterIps } from "@/components/dashboard/agents/agentOwns";
import { settingsOf } from "@/components/dashboard/agents/agentSettings";
import { DashboardContext, type DashboardContextValue } from "@/components/dashboard/context/DashboardContext";
import { EVERYTHING } from "@/components/dashboard/overview/dashboardScope";
import type { AgentProfile } from "@/components/dashboard/shared/types";
import { PortalContext, type PortalView } from "@/components/shared/portalView";
import { getSellablePackages } from "@/components/dashboard/agents/agentPackages";
import { getAgentUsers, getAgentVouchers } from "./realData";

const routersOf = (a: AgentProfile) => [a.routerIp, ...(a.routerIps ?? [])].filter((ip): ip is string => !!ip);

export function AgentView({ agent, children }: { agent: AgentProfile; children: ReactNode }) {
  const whole = useContext(DashboardContext);
  if (!whole) throw new Error("AgentView needs the dashboard around it");
  const {
    vouchers: allVouchers, voucherBatches: allBatches, salesVouchers: allSales, users: allUsers, packages: allPackages, routers: allRouters, cloudGateways: allGateways,
    businessLocations: allSites, accessPoints: allAps, agents: allAgents, activityLog: allActivity, approvalRequests, agentPayments, agentCollections, generateVoucherBatch: generate, findUser: findAnyUser,
  } = whole;

  const businessUsers = useMemo(() => {
    if (!agent.isDefault) return undefined;
    const own = new Set(getAgentUsers(allUsers, allVouchers, allBatches, agent));
    return allUsers.filter((u) => !own.has(u));
  }, [agent, allUsers, allVouchers, allBatches]);
  const portal = useMemo<PortalView>(
    () => ({ agent, businessUsers, base: `/agent-portal/${agent.id}`, can: (...keys) => keys.some((key) => agent.permissions[key] === "Allowed") }),
    [agent, businessUsers],
  );

  const mine = useMemo(() => {
    const allowed = (key: string) => agent.permissions[key] === "Allowed";
    const team = allowed("sales.viewTeam") && !agent.isDefault
      ? allAgents.filter((a) => a.id !== agent.id && !a.isDefault && routersOf(a).some((ip) => routersOf(agent).includes(ip)))
      : [];
    // Vouchers the business gave them show only with that permission.
    const seesGiven = allowed("voucher.viewAssignedByAdmin");
    const byId = new Map(allBatches.map((b) => [b.id, b]));
    const given = (v: { agentId?: string | null }) => v.agentId !== agent.id;
    const owned = getAgentVouchers(allVouchers, allBatches, agent);
    const vouchers = seesGiven ? owned : owned.filter((v) => !given(v));
    const inBatches = new Set(vouchers.map((v) => v.batchId));
    const filled = new Set(allVouchers.map((v) => v.batchId));
    const voucherBatches = allBatches.filter((b) =>
      inBatches.has(b.id) || (!filled.has(b.id) && ((b.agentId === agent.id && (!agent.isDefault || b.agentSide === true)) || (seesGiven && (b.assignedAgentIds ?? []).includes(agent.id)))));
    const sellers = new Set([agent.id, ...team.map((a) => a.id)]);
    const salesVouchers = allSales.filter((v) => agentsOf(v, byId).some((id) => sellers.has(id)));

    // The business's own agent account works on every router; the others on theirs.
    const ips = new Set([...routersOf(agent), ...sellingRouterIps(agent, [...allRouters, ...allGateways])]);
    const showRouters = agent.isDefault || settingsOf(agent).allowViewAssignedRouters;
    const onTheirs = <T extends { ip: string }>(list: T[]) => (agent.isDefault ? list : list.filter((r) => ips.has(r.ip)));
    const routers = onTheirs(allRouters);
    const cloudGateways = onTheirs(allGateways);
    const siteIds = new Set([...routers, ...cloudGateways].map((r) => r.siteId));
    const sellable = new Set(getSellablePackages(allPackages, agent).map((p) => p.id));
    const held = new Set(owned.map((v) => v.packageName));
    return {
      vouchers,
      voucherBatches,
      salesVouchers,
      users: getAgentUsers(allUsers, allVouchers, allBatches, agent),
      // Also ones they can no longer sell but still have vouchers of: their time, data and price come from the package.
      packages: agent.isDefault ? allPackages : allPackages.filter((p) => sellable.has(p.id) || p.agentId === agent.id || held.has(p.name)),
      routers,
      cloudGateways,
      showRouters,
      businessLocations: agent.isDefault ? allSites : allSites.filter((s) => siteIds.has(s.id)),
      accessPoints: agent.isDefault ? allAps : allAps.filter((a) => !!a.routerIp && ips.has(a.routerIp)),
      agents: [agent, ...team, ...allAgents.filter((a) => a.assignedAdminId === agent.id && !team.includes(a) && a.id !== agent.id)],
      activityLog: allActivity.filter((entry) => (entry as { by?: string }).by === `agent:${agent.id}`),
    };
  }, [agent, allVouchers, allBatches, allSales, allUsers, allPackages, allRouters, allGateways, allSites, allAps, allAgents, allActivity]);

  // What they make here is theirs, also when the owner has their dashboard open.
  const generateVoucherBatch = useCallback<DashboardContextValue["generateVoucherBatch"]>(
    (input) => generate({ ...input, actingAgentId: agent.id, agentSide: agent.isDefault ? true : input.agentSide }),
    [generate, agent],
  );

  const value = useMemo<DashboardContextValue>(() => {
    const codes = new Set(mine.users.map((u) => u.voucherUsername));
    const { showRouters: _shown, ...lists } = mine;
    void _shown;
    return {
      ...whole,
      ...lists,
      findUser: (id) => { const user = findAnyUser(id); return user && codes.has(user.voucherUsername) ? user : undefined; },
      findBatch: (id) => mine.voucherBatches.find((b) => b.id === id),
      findVoucher: (code) => mine.vouchers.find((v) => v.code.toLowerCase() === code.toLowerCase()),
      findPackage: (id) => mine.packages.find((p) => p.id === id),
      generateVoucherBatch,
      currentAgent: agent,
      currentAgentId: agent.id,
      // The owner's filters, bins and books are not part of an agent's dashboard.
      dashboardScope: EVERYTHING,
      selectedSiteId: "all",
      voucherTrash: [],
      deletedPackages: [],
      routerTrash: [],
      pppoeCustomers: [],
      agentPayments: agentPayments.filter((p) => p.agentId === agent.id),
      agentCollections: agentCollections.filter((c) => c.agentId === agent.id),
      approvalRequests: approvalRequests.filter((r) => r.agentId === agent.id),
    };
  }, [whole, mine, agent, generateVoucherBatch, findAnyUser, agentPayments, agentCollections, approvalRequests]);

  return (
    <PortalContext.Provider value={portal}>
      <DashboardContext.Provider value={value}>
        <AgentUserRoutes agent={agent}>{children}</AgentUserRoutes>
      </DashboardContext.Provider>
    </PortalContext.Provider>
  );
}
