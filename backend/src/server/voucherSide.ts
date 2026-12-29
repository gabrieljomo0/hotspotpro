import { list, type Vch } from "./packages";
import { getState } from "./store";

// Whose vouchers they are: the business's own, or an agent's (made by that agent, or pushed to them). The same rule as
// frontend/components/dashboard/agents/agentOwns.ts. Pushing moves vouchers to one agent: from then on they are only theirs.

export type SideAgent = { id: string; name?: string; isDefault?: boolean };
export type SideBatch = {
  id: string; reference?: string; packageName?: string; price?: unknown; count?: number; codes?: string[]; agentId?: string | null; agentSide?: boolean;
  assignedAgentIds?: string[]; routerIps?: string[]; walletCharged?: number; createdAtMs?: number; givenAtMs?: number; splitFrom?: string;
};
type Row = { agentId?: string | null; agentSide?: boolean; batchId?: string | null; soldBatch?: { assignedAgentIds?: string[] } };

export const ownerId = (agents = list<SideAgent>("agents")) => agents.find((a) => a?.isDefault)?.id ?? "agent-owner-default";
const madeBy = (row: Row, owner: string) => (row.agentId && (row.agentId !== owner || row.agentSide === true) ? row.agentId : null);

/** The agents a voucher belongs to; none: the business's own. */
export function agentsOf(v: Row, batches: Map<string, { assignedAgentIds?: string[] }>, owner: string): string[] {
  const maker = madeBy(v, owner);
  if (maker) return [maker];
  return ((v.batchId ? batches.get(v.batchId) : undefined) ?? v.soldBatch)?.assignedAgentIds ?? [];
}

/** For each voucher whose sale it is: the agent it was pushed to, else whoever made it. */
/** Outside a business (super admin), pass its batches and agents. */
export function sellerFinder(batches = list<SideBatch>("voucherBatches"), agents = list<SideAgent>("agents")): (v: { agentId?: string | null }) => string {
  const byId = new Map(batches.map((b) => [b?.id, b]));
  const owner = ownerId(agents);
  return (v) => { const of = agentsOf(v as Row, byId, owner); return of.length === 1 ? of[0] : v.agentId ?? ""; };
}

/** Why this unused voucher cannot be pushed, or null. `to` null: back to the business. */
export function pushRefusal(v: Vch, batch: SideBatch | undefined, to: SideAgent | null, owner: string): string | null {
  if ((batch?.walletCharged ?? 0) > 0) return "already paid by an agent";
  const maker = madeBy(v, owner);
  // Given one by one before (its batch is the business's): that can still change. Made by the agent: theirs for good.
  if (maker && !batch?.givenAtMs && (!batch || batch.agentId === maker)) return maker === to?.id ? "already with this agent" : "made by an agent";
  const now = maker ? [maker] : batch?.assignedAgentIds ?? [];
  if (to ? now.length === 1 && now[0] === to.id : now.length === 0) return to ? "already with this agent" : "already yours";
  return null;
}

/**
 * Move these vouchers to the agent. A batch that goes as a whole keeps its name; of one that was partly sold or picked
 * from, the moved part becomes a batch of its own, so what was sold before stays with whoever sold it.
 */
export function pushVouchers(vouchers: Vch[], codes: Set<string>, to: SideAgent | null, now: number): { vouchers: Vch[]; batches: SideBatch[] } {
  const owner = ownerId();
  let batches = [...list<SideBatch>("voucherBatches")];
  const side = to?.isDefault ? true : undefined;
  const past = getState("salesHistory")?.value;
  const soldFrom = new Set((Array.isArray(past) ? (past as (Row & { soldBatch?: { id?: string } })[]) : []).map((v) => v?.batchId ?? v?.soldBatch?.id));
  const groups = new Map<string, Vch[]>();
  for (const v of vouchers) {
    if (!codes.has(v?.code?.toLowerCase())) continue;
    const known = v.batchId && batches.some((b) => b.id === v.batchId);
    const key = known ? v.batchId! : `none:${v.packageName}`;
    groups.set(key, [...(groups.get(key) ?? []), v]);
  }
  const home = new Map<string, string>();
  const taken = (name: string) => batches.some((b) => (b.reference ?? "").toLowerCase() === name.toLowerCase());
  let n = 0;
  for (const [key, moved] of groups) {
    const from = batches.find((b) => b.id === key);
    // Taken back: into the batch they were taken from, when that is still the business's.
    const origin = !to && from?.splitFrom ? batches.find((b) => b.id === from.splitFrom && !b.assignedAgentIds?.length) : undefined;
    if (origin) {
      for (const v of moved) home.set(v.code, origin.id);
      continue;
    }
    const mark = { assignedAgentIds: to ? [to.id] : [], agentSide: side, givenAtMs: to ? now : undefined };
    const size = from ? vouchers.filter((v) => v.batchId === from.id).length : 0;
    if (from && size === moved.length && !soldFrom.has(from.id)) {
      batches = batches.map((b) => (b.id === from.id ? { ...b, ...mark } : b));
      continue;
    }
    const target = from && batches.find((b) => b.splitFrom === from.id && !(b.walletCharged ?? 0) && (b.assignedAgentIds ?? []).join() === mark.assignedAgentIds.join());
    let id = target?.id;
    if (!id) {
      id = `batch-${now}-${++n}`;
      const base = `${from?.reference || moved[0].packageName} ${to?.name ?? "back"}`.replace(/\s+/g, " ").trim();
      let reference = base.slice(0, 60);
      for (let i = 2; taken(reference); i += 1) reference = `${base.slice(0, 55)} ${i}`;
      const pkg = list<{ name: string; price?: unknown; routerIps?: string[]; applyToAllSites?: boolean }>("packages").find((p) => p?.name === moved[0].packageName);
      const made = new Date(now).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
      const fresh = from ?? { isGiveaway: false, note: "", printDesign: "minimal-frame", loginMethod: moved.some((v) => v.password) ? "credentials" : "code", packageName: moved[0].packageName, price: pkg?.price ?? "", routerIps: pkg?.applyToAllSites ? [] : pkg?.routerIps ?? [], hiddenFromAdmin: false };
      // Part of a batch keeps the day that batch was made.
      const day = from ? {} : { createdAt: made, createdAtMs: now };
      batches = [{ ...fresh, id, reference, agentId: owner, ...mark, splitFrom: from?.id, ...day, walletCharged: undefined, count: 0, codes: [] } as unknown as SideBatch, ...batches];
    }
    for (const v of moved) home.set(v.code, id);
  }
  const next = vouchers.map((v) => (codes.has(v?.code?.toLowerCase()) ? ({ ...v, batchId: home.get(v.code) ?? v.batchId, agentId: owner, agentSide: side } as Vch) : v));
  const touched = new Set([...home.values(), ...groups.keys()]);
  const inBatch = new Map<string, string[]>();
  for (const v of next) if (v?.batchId && touched.has(v.batchId)) inBatch.set(v.batchId, [...(inBatch.get(v.batchId) ?? []), v.code]);
  // The part that was given is gone once all of it came back and none was sold.
  const emptied = (b: SideBatch) => !!b.splitFrom && groups.has(b.id) && !inBatch.has(b.id) && !soldFrom.has(b.id);
  return { vouchers: next, batches: batches.filter((b) => !emptied(b)).map((b) => (touched.has(b.id) ? { ...b, codes: inBatch.get(b.id) ?? [], count: inBatch.get(b.id)?.length ?? 0 } : b)) };
}
