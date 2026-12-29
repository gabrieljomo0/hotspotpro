// A renewal gives a voucher its package again. When the customer paid for it, it is a sale like any other: a record of
// its own among the past sales, dated the day of the renewal, linked to the voucher and to whoever sold that. It is no
// voucher: nobody can sign in with it. The business chooses whether it counts, and can change that later.

import { list, priceOf, type Pkg, type Vch } from "./packages";
import { getState, setState } from "./store";

export type SaleRow = Vch & { renewalOf?: string; soldBatch?: Record<string, unknown>; removedAtMs?: number };
type Batch = { id: string; reference?: string; routerIps?: string[]; assignedAgentIds?: string[] };

export function addRenewalSale(v: Vch, pkg: Pkg, counted: boolean, now = Date.now()): string {
  const past = list<SaleRow>("salesHistory");
  const taken = new Set([...past, ...list<Vch>("vouchers")].map((r) => r.code.toLowerCase()));
  let n = 1;
  while (taken.has(`${v.code}-R${n}`.toLowerCase())) n += 1;
  const code = `${v.code}-R${n}`;
  const batch = v.batchId ? list<Batch>("voucherBatches").find((b) => b?.id === v.batchId) : undefined;
  const was = "Counter Sale";
  const row = {
    code, password: null, packageName: pkg.name, status: "Used", delivery: v.delivery, saleType: counted ? was : "Giveaway",
    ...(counted ? {} : { freeByHand: { at: now, was } }),
    usedByCustomerId: null, redeemerPhone: v.saleType === "Online" ? null : v.redeemerPhone ?? null, agentId: v.agentId, batchId: null,
    ...((v as { agentSide?: boolean }).agentSide ? { agentSide: true } : {}),
    generatedAt: v.generatedAt, generatedAtMs: v.generatedAtMs, usedAtMs: now, activatedAtMs: now, soldPrice: priceOf(pkg), renewalOf: v.code,
    ...(v.firstRouterIp ? { firstRouterIp: v.firstRouterIp } : {}),
    ...(batch ? { soldBatch: { id: batch.id, reference: batch.reference ?? "", routerIps: batch.routerIps ?? [], assignedAgentIds: batch.assignedAgentIds ?? [], walletCharged: 0 } } : {}),
  };
  setState("salesHistory", [row, ...((getState("salesHistory")?.value as unknown[] | undefined) ?? [])], "server");
  return code;
}
