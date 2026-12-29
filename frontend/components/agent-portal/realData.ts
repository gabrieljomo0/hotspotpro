// Turns the account's real ActiveUser list into the numbers/rows an agent
// portal widget needs, scoped to one router — no sample data involved.

import { dataText, GB } from "@/lib/dataSize";
import type { ActiveUser, RouterInfo } from "../dashboard/data/dashboard-data";
import type { AgentProfile, Voucher, VoucherBatch } from "../dashboard/shared/types";
import { madeByAgent } from "../dashboard/agents/agentOwns";
import { routerForUser } from "../dashboard/active-users/sessionInsights";

export function getScopedUsers(
  users: ActiveUser[],
  routers: RouterInfo[],
  routerIp: string | null,
): ActiveUser[] {
  if (!routerIp || routers.length === 0) return [];
  return users.filter((user) => routerForUser(user, routers)?.ip === routerIp);
}

export function parseDataSize(value: string): number {
  const match = value.match(/([\d.]+)\s*(GB|MB)/i);
  if (!match) return 0;
  const amount = parseFloat(match[1]);
  return match[2].toUpperCase() === "MB" ? amount / 1000 : amount;
}

export function formatGB(gb: number): string {
  return dataText(gb * GB);
}

export function statusBreakdown(scopedUsers: ActiveUser[]) {
  const colors: Record<string, string> = {
    Online: "#1a1a1a",
    Idle: "#1a1a1a",
    "Expiring Soon": "#a3a3a3",
    Disconnected: "#d4d4d4",
    Expired: "#d4d4d4",
    Blocked: "#1a1a1a",
    Paused: "#a3a3a3",
  };
  const counts = new Map<string, number>();
  scopedUsers.forEach((u) => counts.set(u.status, (counts.get(u.status) ?? 0) + 1));
  const total = scopedUsers.length || 1;
  return Array.from(counts.entries()).map(([name, value]) => ({
    name,
    value,
    percentage: `${((value / total) * 100).toFixed(1)}%`,
    color: colors[name] ?? "#d4d4d4",
  }));
}

export function topUsersByData(scopedUsers: ActiveUser[], limit = 5) {
  return [...scopedUsers]
    .map((u) => ({ phone: u.phone, usageGb: parseDataSize(u.dataUsed) }))
    .sort((a, b) => b.usageGb - a.usageGb)
    .slice(0, limit)
    .map((u) => ({ phone: u.phone, usage: formatGB(u.usageGb) }));
}


/** The agent's own vouchers: ones they made, ones in their batches, and ones the admin sent them. */
export function getAgentVouchers(vouchers: Voucher[], batches: VoucherBatch[], agent: Pick<AgentProfile, "id">): Voucher[] {
  const myBatchIds = new Set(
    batches.filter((b) => madeByAgent(b, agent.id) || (b.assignedAgentIds ?? []).includes(agent.id)).map((b) => b.id),
  );
  return vouchers.filter((v) => madeByAgent(v, agent.id) || (!!v.batchId && myBatchIds.has(v.batchId)));
}

/** The agent's own customers: everyone who signed in with one of the agent's vouchers. Not the
 *  whole router or business. */
export function getAgentUsers(
  users: ActiveUser[],
  vouchers: Voucher[],
  batches: VoucherBatch[],
  agent: Pick<AgentProfile, "id">,
): ActiveUser[] {
  const myCodes = new Set(getAgentVouchers(vouchers, batches, agent).map((v) => v.code.trim().toLowerCase()));
  if (myCodes.size === 0) return [];
  return users.filter((u) => myCodes.has(String(u.voucherUsername ?? "").trim().toLowerCase()));
}
