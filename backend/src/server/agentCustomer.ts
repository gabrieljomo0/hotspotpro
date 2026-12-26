// What an agent may do for a customer: the permissions the owner gave them, on their own router's vouchers only.
import type { Session } from "./auth";
import { findVoucher, list } from "./packages";
import { agentScope, filterByScope } from "./staff";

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
