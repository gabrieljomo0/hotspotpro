// The one rule for what a sale is and what it is worth. Every page that counts sales uses these, so
// the Dashboard, Revenue, Agents, Reports and the agent's own pages always agree.

import type { Voucher, VoucherBatch } from "./types";

/** Giveaways and free trials bring in no money. */
export const isFreeVoucher = (v: Voucher) => v.saleType === "Giveaway" || v.saleType === "Free Trial";

/** Used, or used first and run out since. One that expired without ever being used was never sold. */
export const wasUsed = (v: Voucher) => v.status === "Used" || (v.status === "Expired" && !!(v.usedAtMs || v.activatedAtMs));

/** A sale: a voucher that was used and paid for. */
export const isPaidSale = (v: Voucher) => wasUsed(v) && !isFreeVoucher(v);

/** The price it was sold at (kept on the voucher), else the package's price for older sales. Free ones are 0. */
export const saleAmount = (v: Voucher, priceByPackage: Record<string, number>) =>
  isFreeVoucher(v) ? 0 : v.soldPrice ?? priceByPackage[v.packageName] ?? 0;

/** The batch of a voucher; for a past sale whose batch was deleted too, what was kept of it. */
export function batchOf(v: Voucher, batchById: Map<string, VoucherBatch>): Pick<VoucherBatch, "routerIps" | "assignedAgentIds" | "walletCharged"> | undefined {
  return (v.batchId ? batchById.get(v.batchId) : undefined) ?? v.soldBatch;
}

/** Vouchers in the list plus past sales whose voucher was deleted or cleaned up (a restored one counts once). */
export function withPastSales(vouchers: Voucher[], past: Voucher[]): Voucher[] {
  if (past.length === 0) return vouchers;
  const have = new Set(vouchers.map((v) => v.code.toLowerCase()));
  return [...vouchers, ...past.filter((v) => !have.has(v.code.toLowerCase()))];
}
