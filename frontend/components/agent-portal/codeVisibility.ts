"use client";

// Main hotspot settings → Agents → "Agents can see voucher codes". When off, the agent portal's
// lists show codes masked (last 2 characters only). Printed sheets still carry the full codes,
// because a printed voucher has to be readable to be sold.

import { useParams } from "next/navigation";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { policyForAgent } from "@/components/dashboard/agents/portalRules";

/** For the agent in the portal's address (/agent-portal/<agentId>/…): their own rule, else the business's. */
export function useShowVoucherCodes(): boolean {
  const { hotspotPolicySettings, agents } = useDashboard();
  const params = useParams<{ agentId?: string }>();
  const agent = agents.find((a) => a.id === params?.agentId);
  if (!hotspotPolicySettings) return true;
  return policyForAgent(agent, hotspotPolicySettings).allowAgentsToViewVoucherCodes !== false;
}

export function maskCode(code: string): string {
  return code.length <= 2 ? "••" : `${"•".repeat(Math.min(6, code.length - 2))}${code.slice(-2)}`;
}
