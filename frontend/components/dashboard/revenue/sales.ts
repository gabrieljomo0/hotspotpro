// One set of rules for what a sale is, when it happened, who sold it and which router it belongs to.
// Revenue Overview, Router & Agent Revenue, Transactions and Reports all count with these, so their totals agree.

import type { AgentProfile, Voucher, VoucherBatch } from "@/components/dashboard/shared/types";
import type { VoucherSource } from "@/components/agent-portal/salesData";
import { saleTimeMs } from "@/components/dashboard/agents/agentLedger";

export { saleTimeMs };

/** "GH₵ 1,250.50" → 1250.5 */
export function parsePrice(price: string): number {
  const match = String(price ?? "").match(/[\d,.]+/);
  const n = match ? parseFloat(match[0].replace(/,/g, "")) : 0;
  return Number.isFinite(n) ? n : 0;
}

/** Giveaways and free trials bring in no money. */
export const isFreeVoucher = (v: Voucher) => v.saleType === "Giveaway" || v.saleType === "Free Trial";

/**
 * A sale: a voucher that was used and paid for. Vouchers used on the router keep the sale type
 * "Unassigned" (nobody marked them), and they are walk-in sales like "Counter Sale".
 */
export const isPaidSale = (v: Voucher) => v.status === "Used" && !isFreeVoucher(v);

/** Online = bought with Mobile Money on the login page; everything else paid is walk-in. */
export const isOnlineSale = (v: Voucher) => v.saleType === "Online";
export const channelOf = (v: Voucher): "Online" | "Walk-in" => (isOnlineSale(v) ? "Online" : "Walk-in");

type Batches = Map<string, VoucherBatch>;
type Agents = Map<string, AgentProfile>;

/** Who sold a voucher: the agent its batch was pushed to (when pushed to one agent), else whoever made it. */
export function sellerOf(v: Voucher, batchById: Batches): string {
  const batch = v.batchId ? batchById.get(v.batchId) : undefined;
  if (batch && batch.assignedAgentIds.length === 1 && batch.assignedAgentIds[0] !== v.agentId) return batch.assignedAgentIds[0];
  return v.agentId;
}

/** Where the seller got the voucher: made it free, bought it from their wallet, or the admin pushed it to them. */
export function sourceOfSale(v: Voucher, batchById: Batches): VoucherSource {
  if (sellerOf(v, batchById) !== v.agentId) return "sent";
  const batch = v.batchId ? batchById.get(v.batchId) : undefined;
  return (batch?.walletCharged ?? 0) > 0 ? "bought" : "made";
}

/**
 * The one router a sale belongs to: its batch's router when the batch is for one router, else the router of the
 * agent who sold it, else the batch's first router. One router per sale, so router totals add up to the grand total.
 */
export function routerIpOf(v: Voucher, batchById: Batches, agentById: Agents): string | null {
  const ips = v.batchId ? batchById.get(v.batchId)?.routerIps ?? [] : [];
  if (ips.length === 1) return ips[0];
  return agentById.get(sellerOf(v, batchById))?.routerIp ?? agentById.get(v.agentId)?.routerIp ?? ips[0] ?? null;
}
