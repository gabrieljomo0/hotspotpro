// Whose vouchers they are. A voucher made in an agent's portal, or pushed to an agent, is that agent's. All others are
// the business's own, and stay out of every agent's vouchers, customers and sales.
//
// The owner's own agent profile shares its id with the dashboard: what was made in that portal carries `agentSide`.

import { DEFAULT_AGENT_ID } from "../context/utils";
import type { Voucher, VoucherBatch } from "../shared/types";

type Made = { agentId?: string | null; agentSide?: boolean };

export const madeByAgent = (row: Made, agentId: string) => row.agentId === agentId && (agentId !== DEFAULT_AGENT_ID || row.agentSide === true);

/** The agents a voucher belongs to; none: it is the business's own. */
export function agentsOf(voucher: Voucher | undefined, batchById: Map<string, VoucherBatch>): string[] {
  if (!voucher) return [];
  if (voucher.agentId && madeByAgent(voucher, voucher.agentId)) return [voucher.agentId];
  return (voucher.batchId ? batchById.get(voucher.batchId)?.assignedAgentIds : voucher.soldBatch?.assignedAgentIds) ?? [];
}

type Router = { ip: string; status?: string };
/**
 * The routers an agent makes vouchers for. The owner's own profile may still name a router that was since replaced:
 * then the business's routers that are working (else those that were ever connected, else all of them).
 */
export function sellingRouterIps(agent: { routerIp?: string | null; isDefault?: boolean }, routers: Router[]): string[] {
  const own = routers.filter((r) => r.ip === agent.routerIp);
  if (own.length || !agent.isDefault) return own.map((r) => r.ip);
  const working = routers.filter((r) => /^(online|connected)$/i.test(r.status ?? ""));
  // "pending-…": added here but never connected, so nobody signs in there.
  const connected = routers.filter((r) => !r.ip.startsWith("pending-"));
  return (working.length ? working : connected.length ? connected : routers).map((r) => r.ip);
}
