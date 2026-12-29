// The bell: voucher stock low or empty, an agent's own stock low, and vouchers an agent made. Worked out
// here, so they also come when nobody has a dashboard open. The rules are set in Settings -> Alerts.
// Vouchers an agent made can also be sent by email and SMS (agent page -> Settings).

import { sellerFinder } from "./voucherSide";
import crypto from "node:crypto";
import { list, type Vch } from "./packages";
import { region } from "./region";
import { sendMailDetailed } from "./mail";
import { sendSms } from "./sms";
import { said, tellOwner } from "./ownerTexts";
import { currentTenantId, getState, setState } from "./store";

type RuleType = "voucherStockLow" | "voucherStockEmpty" | "voucherGenerated" | "agentStockLow";
type Rule = { id: string; type: RuleType; enabled: boolean; scopeType: "all" | "business" | "router"; scopeId: string | null; thresholdValue: number | null; notifyAdmin: boolean; notifyAgents: boolean };
type AgentRow = { id: string; name?: string; isDefault?: boolean; routerIp?: string | null; requiresWalletFunding?: boolean; walletBalance?: number; settings?: Record<string, unknown> };
type Where = { routerIp?: string | null; agentId?: string };

const rule = (id: string, type: RuleType, thresholdValue: number | null, notifyAgents = false): Rule => ({ id, type, enabled: true, scopeType: "all", scopeId: null, thresholdValue, notifyAdmin: true, notifyAgents });
const DEFAULT_RULES = [rule("rule-voucher-stock-low", "voucherStockLow", 20), rule("rule-voucher-stock-empty", "voucherStockEmpty", 0), rule("rule-voucher-generated", "voucherGenerated", null), rule("rule-agent-stock-low", "agentStockLow", 10, true)];

const when = (now: number) => new Date(now).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: region().timezone });

/** The rule that counts here: one for this router, else its site, else the one for everything. */
function ruleFor(type: RuleType, routerIp?: string | null): Rule | null {
  const saved = list<Rule>("alertRules");
  const rules = [...saved, ...DEFAULT_RULES.filter((d) => !saved.some((r) => r?.id === d.id))].filter((r) => r?.type === type && r.enabled);
  const site = routerIp ? list<{ ip?: string; siteId?: string | null }>("routers").find((r) => r?.ip === routerIp)?.siteId : null;
  return (routerIp && rules.find((r) => r.scopeType === "router" && r.scopeId === routerIp)) || (site && rules.find((r) => r.scopeType === "business" && r.scopeId === site)) || rules.find((r) => r.scopeType === "all") || null;
}

function ring(r: Rule, message: string, to: Where, now: number) {
  const event = (audience: "admin" | "agent", agentId: string | null) => ({ id: `alert-${now}-${crypto.randomBytes(3).toString("hex")}`, ruleType: r.type, message, timestamp: when(now), audience, agentId, read: false });
  const events = r.notifyAdmin ? [event("admin", null)] : [];
  if (r.notifyAgents) {
    const ids = to.agentId ? [to.agentId] : to.routerIp ? list<AgentRow>("agents").filter((a) => a?.routerIp === to.routerIp).map((a) => a.id) : [];
    events.push(...ids.map((id) => event("agent", id)));
  }
  if (events.length) setState("alertEvents", [...events, ...list<Record<string, unknown>>("alertEvents")].slice(0, 500), "server");
}

/** One line in the owner's own bell. */
export function ringOwner(ruleType: string, message: string, now = Date.now()) {
  setState("alertEvents", [{ id: `alert-${now}-${crypto.randomBytes(3).toString("hex")}`, ruleType, message, timestamp: when(now), audience: "admin", agentId: null, read: false }, ...list<Record<string, unknown>>("alertEvents")].slice(0, 500), "server");
}

type Stock = { pkg: Record<string, number>; agent: Record<string, number> };

const stockSeen = new Map<string, string>();

/** Compare what is left to sell with the last look, and alert once when it drops to the limit or to nothing. */
export function checkStock(now = Date.now()) {
  // Nothing sold or made since the last look: nothing to compare.
  const seen = `${getState("vouchers")?.seq}|${getState("agents")?.seq}`;
  const tenant = currentTenantId() ?? "";
  if (stockSeen.get(tenant) === seen) return;
  stockSeen.set(tenant, seen);
  const vouchers = list<Vch>("vouchers");
  const last = getState("stockAlertState")?.value as Stock | undefined;
  if (!vouchers.length && !last) return;
  const agents = new Map(list<AgentRow>("agents").filter((a) => a && !a.isDefault).map((a) => [a.id, a]));
  const stock: Stock = { pkg: {}, agent: {} };
  const sellerOf = sellerFinder();
  for (const v of vouchers) {
    const one = v?.status === "Available" ? 1 : 0;
    stock.pkg[v.packageName] = (stock.pkg[v.packageName] ?? 0) + one;
    const holder = sellerOf(v);
    if (agents.has(holder)) stock.agent[holder] = (stock.agent[holder] ?? 0) + one;
  }
  if (JSON.stringify(last) === JSON.stringify(stock)) return;
  setState("stockAlertState", stock, "server");
  if (!last) return; // the first look only records it
  for (const [name, left] of Object.entries(stock.pkg)) {
    const was = last.pkg?.[name];
    if (was === undefined || left >= was) continue;
    const empty = left === 0 ? ruleFor("voucherStockEmpty") : null;
    const low = ruleFor("voucherStockLow");
    const text = (words: string) => tellOwner("stock", `HotspotPro: ${said(name, 30)} vouchers are ${words}`);
    if (empty) { ring(empty, `"${name}" vouchers are finished. None left to sell.`, {}, now); text("finished. None left to sell."); }
    else if (left > 0 && low && left <= (low.thresholdValue ?? 20) && was > (low.thresholdValue ?? 20)) { ring(low, `"${name}" vouchers are running low: ${left} left.`, {}, now); text(`running low: ${left} left.`); }
  }
  for (const [id, left] of Object.entries(stock.agent)) {
    const was = last.agent?.[id];
    const agent = agents.get(id)!;
    const low = ruleFor("agentStockLow", agent.routerIp);
    const limit = low?.thresholdValue ?? 10;
    if (was !== undefined && low && left < was && left <= limit && was > limit) ring(low, `${agent.name ?? "An agent"} has ${left} voucher${left === 1 ? "" : "s"} left to sell.`, { routerIp: agent.routerIp, agentId: id }, now);
  }
}

/** An agent's screen saved new vouchers: ring the bell, and email / text the owner when that is on for this agent. */
export async function agentMadeVouchers(agentId: string, before: unknown, after: unknown, now = Date.now()) {
  const old = new Set((Array.isArray(before) ? (before as Vch[]) : []).map((v) => String(v?.code)));
  const groups = new Map<string, { batchId: string | null; packageName: string; n: number }>();
  for (const v of Array.isArray(after) ? (after as Vch[]) : []) {
    if (!v || v.agentId !== agentId || old.has(String(v.code))) continue;
    const key = `${v.batchId}|${v.packageName}`;
    const g = groups.get(key) ?? { batchId: v.batchId, packageName: v.packageName, n: 0 };
    g.n += 1;
    groups.set(key, g);
  }
  const agent = list<AgentRow>("agents").find((a) => a?.id === agentId);
  if (!agent || agent.isDefault || !groups.size) return;
  const s = agent.settings ?? {};
  const brand = (getState("branding")?.value ?? {}) as { supportEmail?: string; supportNumber?: string };
  const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  for (const g of groups.values()) {
    const batch = list<{ id?: string; reference?: string }>("voucherBatches").find((b) => b?.id === g.batchId)?.reference;
    const router = list<{ ip?: string; name?: string }>("routers").find((r) => r?.ip === agent.routerIp)?.name?.split(" (")[0];
    let message = `${agent.name ?? "An agent"} generated ${g.n} voucher${g.n === 1 ? "" : "s"} for "${g.packageName}"${batch ? ` (batch ${batch})` : ""}${router ? ` on ${router}` : ""}.`;
    const r = ruleFor("voucherGenerated", agent.routerIp);
    if (r) ring(r, message, { routerIp: agent.routerIp }, now);
    if (s.notifyOnVoucherGeneration !== true) continue;
    if (agent.requiresWalletFunding) message += ` Wallet balance now ${region().symbol} ${(Number(agent.walletBalance) || 0).toLocaleString("en-US")}.`;
    const log = async (channel: "Email" | "SMS", to: string, send: () => Promise<{ ok: boolean; detail: string }>) => {
      const sent = to ? await send() : { ok: false, detail: "No address or number to send to." };
      const entry = { id: `vga-${now}-${crypto.randomBytes(3).toString("hex")}`, agentId, agentName: agent.name ?? "", channel, to: to || null, message, sentAt: when(now), status: !to ? "No destination" : sent.ok ? "Sent" : "Not sent", ...(sent.ok ? {} : { detail: sent.detail.slice(0, 160) }) };
      setState("agentVoucherAlertLog", [entry, ...list<Record<string, unknown>>("agentVoucherAlertLog")].slice(0, 50), "server");
    };
    if (s.notifyByEmail !== false) {
      const to = text(s.notifyEmailOverride) || text(brand.supportEmail);
      await log("Email", to, () => sendMailDetailed(to, `${agent.name ?? "An agent"} made vouchers`, message));
    }
    if (s.notifyBySms === true) {
      const to = text(s.notifyPhoneOverride) || text(brand.supportNumber);
      await log("SMS", to, () => sendSms(to, message));
    }
  }
}
