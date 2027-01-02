// What an agent may do for a customer: the permissions the owner gave them, on their own router's vouchers only.
import type { Session } from "./auth";
import { findVoucher, list } from "./packages";
import { agentScope, filterByScope } from "./staff";
import { agentsOf, ownerId, type SideBatch } from "./voucherSide";

export const AGENT_NEEDS: Record<string, string[]> = {
  extend: ["users.edit"], renew: ["users.edit"], package: ["users.edit"], topup: ["users.edit"], redeem: ["users.edit"], move: ["users.edit"],
  pause: ["users.terminateOwn", "users.terminateOther"], resume: ["users.terminateOwn", "users.terminateOther"],
  end: ["users.block"], block: ["users.block"], unblock: ["users.block"],
};

export function agentMayDo(session: Session, voucher: unknown, permissions: string[]): boolean {
  if (session.role !== "agent") return false;
  const me = list<{ id: string; isDefault?: boolean; status?: string; permissions?: Record<string, string> }>("agents").find((a) => a.id === session.sub);
  const scope = agentScope(session);
  if (!me || !scope || me.status !== "Active") return false;
  if (!me.isDefault && !permissions.some((p) => me.permissions?.[p] === "Allowed")) return false;
  return (filterByScope(scope, "vouchers", [voucher]) as unknown[]).length === 1;
}

type Coded = { code?: string; agentId?: string | null; batchId?: string | null };
/**
 * The vouchers (lowercase codes, sold ones included) a report may be about, or null for no limit.
 * An agent: their own, as on their screens. The owner looking at an agent's dashboard (`wanted`): that agent's.
 */
export function reportCodes(session: Session, wanted = ""): Set<string> | null {
  if (session.role !== "agent" && !wanted) return null;
  const rows = [...list<Coded>("vouchers"), ...list<Coded>("salesHistory")].filter((v) => v?.code);
  const scope = session.role === "agent" ? agentScope(session) : null;
  const mine = scope && !scope.all
    ? (filterByScope(scope, "vouchers", rows) as Coded[])
    : (() => {
        const batches = new Map(list<SideBatch>("voucherBatches").map((b) => [b?.id, b]));
        const owner = ownerId();
        const id = session.role === "agent" ? session.sub : wanted;
        return rows.filter((v) => agentsOf(v, batches, owner).includes(id));
      })();
  return new Set(mine.map((v) => String(v.code).toLowerCase()));
}

/** Whether this agent has one of these permissions now (the business's own agent account has them all). */
export function agentHas(session: Session, permissions: string[]): boolean {
  if (session.role !== "agent") return false;
  const me = list<{ id: string; isDefault?: boolean; status?: string; permissions?: Record<string, string> }>("agents").find((a) => a.id === session.sub);
  return !!me && me.status === "Active" && (me.isDefault === true || permissions.some((p) => me.permissions?.[p] === "Allowed"));
}
/** Who is online, their data and the sites they visit: "See users" or "View live sessions". */
export const mayReadUse = (session: Session | null | undefined): session is Session => !!session && (session.role === "admin" || agentHas(session, ["users.view", "users.viewSessions"]));

/** What each router message an agent's screen sends goes with (disconnect, pause, block, delete and their undo). */
const ROUTER_NEEDS: Record<string, string[]> = {
  "kick-user": ["users.terminateOwn", "users.terminateOther", "users.edit", "users.block"],
  "block-user": ["users.terminateOwn", "users.terminateOther", "users.block"],
  "unblock-user": ["users.terminateOwn", "users.terminateOther", "users.block"],
};

/**
 * The few router messages an agent may send, to their own router: copy the vouchers, and sign one of their
 * customers out or back in. Gives the message to send (the device address comes from the router's own list,
 * never from the browser), or null when it is not allowed.
 */
export function agentRouterAction(session: Session, body: { ip?: string; action?: string; username?: string }): { action: string; username?: string; mac?: string } | null {
  const scope = agentScope(session);
  if (!scope || session.ro || (!scope.all && !scope.routers.has(String(body.ip ?? "")))) return null;
  const action = String(body.action ?? "");
  if (action === "sync-vouchers") return { action };
  const needs = Object.hasOwn(ROUTER_NEEDS, action) ? ROUTER_NEEDS[action] : null;
  const voucher = needs ? findVoucher(String(body.username ?? "")) : null;
  if (!needs || !voucher || !agentMayDo(session, voucher, needs)) return null;
  const row = list<{ voucherUsername?: string; macAddress?: string; routerIp?: string }>("activeUsers")
    .find((u) => String(u?.voucherUsername ?? "").toLowerCase() === voucher.code.toLowerCase());
  return { action, username: voucher.code, mac: row?.macAddress || undefined };
}
