import { GB } from "@/server/dataSize";
import { NextResponse } from "next/server";
import { sessionFromRequest } from "@/server/auth";
import { findPackageByName, lengthText, list, logActivity, packageBytes, voucherLimitBy, type Vch } from "@/server/packages";
import { staffMaySeeVoucher, staffOf, staffPerms } from "@/server/staff";
import { setState } from "@/server/store";
import { whoDid, withChange } from "@/server/voucherHistory";

// What the owner does with vouchers nobody has signed in with yet: one, a few, or all of a batch, in one save.
//   POST { codes: [...], action: "block" | "unblock" | "sold" | "unsold" | "free" | "paid" }
//        { codes, action: "extend", minutes } | { codes, action: "topup", gb } | { codes, action: "agent", agentId }
// "free": it was given away, so it leaves the revenue ("paid" counts it again); also for one a customer is on.
// For the rest, vouchers a customer is on are left alone (they have /api/customers/action); the answer says how many changed.
const no = (message: string, status: number) => NextResponse.json({ message }, { status });
const ACTIONS = ["block", "unblock", "sold", "unsold", "free", "paid", "extend", "topup", "agent"] as const;
type Action = (typeof ACTIONS)[number];
type Agent = { id: string; name?: string; status?: string; isDefault?: boolean; routerIp?: string | null; routerIps?: string[] };
type Batch = { id: string; routerIps?: string[]; assignedAgentIds?: string[]; walletCharged?: number };

const DONE: Record<Action, string> = {
  block: "Blocked", unblock: "Unblocked", sold: "Marked as sold", unsold: "Put back to not sold", free: "Given for free, out of the revenue", paid: "Counted as a sale again", extend: "Extended", topup: "Added data to", agent: "Gave to an agent",
};

export async function POST(request: Request) {
  const session = sessionFromRequest(request);
  if (!session) return no("Not signed in.", 401);
  if (session.ro) return no("You are only viewing this business.", 403);
  const staff = session.st ? staffOf(session) : null;
  if (session.role !== "admin" || (session.st && (!staff || !staffPerms(staff).vouchers))) return no("You are not allowed to do this. Ask the business owner.", 403);

  const body = (await request.json().catch(() => ({}))) as { codes?: unknown; action?: unknown; minutes?: unknown; gb?: unknown; agentId?: unknown };
  const action = body.action as Action;
  if (!ACTIONS.includes(action)) return no("Unknown action.", 400);
  const codes = new Set((Array.isArray(body.codes) ? body.codes : []).slice(0, 20_000).map((c) => String(c).toLowerCase()));
  if (!codes.size) return no("Choose the vouchers first.", 400);
  const minutes = Number(body.minutes);
  const gb = Number(body.gb);
  if (action === "extend" && (!(minutes > 0) || minutes > 366 * 1440)) return no("Choose how much time to add, up to 366 days.", 400);
  if (action === "topup" && (!(gb > 0) || gb > 10_000)) return no("Choose how much data to add.", 400);
  const agent = action === "agent" ? list<Agent>("agents").find((a) => a?.id === body.agentId) : undefined;
  if (action === "agent" && (!agent || (!agent.isDefault && agent.status !== "Active"))) return no("Choose an active agent.", 400);
  const batches = new Map(list<Batch>("voucherBatches").map((b) => [b?.id, b]));

  const now = Date.now();
  const by = whoDid(session);
  const changed: string[] = [];
  const why = new Map<string, number>();
  const skip = (reason: string) => { why.set(reason, (why.get(reason) ?? 0) + 1); };

  const change = (v: Vch): Vch | string => {
    if (action === "unsold") {
      return v.soldByHandMs && !v.activatedAtMs && v.status === "Used"
        ? { ...v, status: "Available", usedAtMs: undefined, soldByHandMs: undefined, soldPrice: undefined, ...(v.saleType === "Counter Sale" ? { saleType: "Unassigned" } : {}) }
        : "not marked as sold by hand, or already used";
    }
    if (action === "free") {
      if (v.saleType === "Giveaway" || v.saleType === "Free Trial") return "already free";
      if (v.saleType === "Online") return "paid online";
      if (v.status === "Expired" && !v.activatedAtMs && !v.usedAtMs) return "expired without being used";
      // Marked as sold by hand and not used yet: that was no sale, so it is an unused voucher again.
      const waiting = v.soldByHandMs && !v.activatedAtMs && v.status === "Used";
      return { ...v, saleType: "Giveaway", freeByHand: { at: now, was: waiting && v.saleType === "Counter Sale" ? "Unassigned" : v.saleType }, ...(waiting ? { status: "Available" as const, usedAtMs: undefined, soldByHandMs: undefined, soldPrice: undefined } : {}) };
    }
    if (action === "paid") return v.freeByHand ? { ...v, saleType: v.freeByHand.was, freeByHand: undefined } : "not marked as free by hand";
    if (v.activatedAtMs || v.status !== "Available") return "already used, sold or expired";
    if (action === "block") return v.hold ? "already blocked" : { ...v, hold: "blocked" };
    if (action === "unblock") return v.hold ? { ...v, hold: undefined } : "not blocked";
    if (action === "sold") {
      if (v.hold) return "blocked";
      if (v.saleType === "Giveaway" || v.saleType === "Free Trial") return "a giveaway, not for sale";
      return { ...v, status: "Used", usedAtMs: now, soldByHandMs: now, ...(v.saleType === "Unassigned" ? { saleType: "Counter Sale" } : {}) };
    }
    if (action === "extend") return voucherLimitBy(v) === "data" ? "without a time limit" : { ...v, extraSeconds: (v.extraSeconds ?? 0) + Math.round(minutes * 60), changes: withChange(v, { at: now, kind: "extend", seconds: Math.round(minutes * 60), by }) };
    if (action === "topup") {
      const pkg = findPackageByName(v.packageName);
      return !pkg || packageBytes(pkg) === null || voucherLimitBy(v) === "days" ? "with unlimited data" : { ...v, extraBytes: (v.extraBytes ?? 0) + Math.round(gb * GB), changes: withChange(v, { at: now, kind: "data", bytes: Math.round(gb * GB), by }) };
    }
    const batch = v.batchId ? batches.get(v.batchId) : undefined;
    const side = (v as { agentSide?: boolean }).agentSide === true;
    if (v.agentId === agent!.id && (!agent!.isDefault || side)) return "already with this agent";
    // Those count for the agent the whole batch was given to, or were paid from a wallet.
    if (batch?.assignedAgentIds?.length) return "in a batch already pushed to an agent";
    if ((batch?.walletCharged ?? 0) > 0) return "already paid by an agent";
    const own = [agent!.routerIp, ...(agent!.routerIps ?? [])].filter(Boolean);
    if (!agent!.isDefault && batch?.routerIps?.length && !batch.routerIps.some((ip) => own.includes(ip))) return "for a router this agent is not on";
    // The owner's own profile has the id of the business: only the mark puts it on the agent side.
    return { ...v, agentId: agent!.id, agentSide: agent!.isDefault ? true : undefined } as Vch;
  };

  const next = list<Vch>("vouchers").map((v) => {
    if (!v?.code || !codes.has(v.code.toLowerCase())) return v;
    if (staff && !staffMaySeeVoucher(staff, v as unknown as Record<string, unknown>)) return v;
    const to = change(v);
    if (typeof to === "string") { skip(to); return v; }
    changed.push(v.code);
    return to;
  });
  // Renewals are sales without a voucher of their own (see renewalSale.ts): only counted or not.
  const past = list<Vch & { renewalOf?: string }>("salesHistory");
  const pastNext = action !== "free" && action !== "paid" ? past : past.map((v) => {
    if (!v?.renewalOf || !codes.has(v.code.toLowerCase())) return v;
    if (staff && !staffMaySeeVoucher(staff, v as unknown as Record<string, unknown>, true)) return v;
    const to = change(v);
    if (typeof to === "string") { skip(to); return v; }
    changed.push(v.code);
    return to;
  });
  const skipped = [...why].map(([reason, n]) => `${n} ${reason}`).join(", ");
  if (!changed.length) return no(skipped ? `Nothing was changed: ${skipped}.` : "Those vouchers are no longer in the list.", 409);
  if (pastNext.some((v, i) => v !== past[i])) setState("salesHistory", pastNext, "server");
  setState("vouchers", next, "server");
  const what = changed.length === 1 ? `voucher ${changed[0]}` : `${changed.length} ${action === "free" || action === "paid" ? "" : "unused "}vouchers`;
  logActivity(`${DONE[action]}: ${what}${agent ? ` (${agent.name ?? agent.id})` : action === "extend" ? ` (${lengthText(minutes)})` : action === "topup" ? ` (${gb} GB)` : ""}.`, "Voucher", null, now);
  return NextResponse.json({ ok: true, changed, skipped });
}
