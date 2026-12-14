// What each agent does, recorded on the server so the owner sees it on the agent's page
// (Agents -> agent -> Activity) without opening the agent's dashboard.
// Written when an agent signs in and whenever an agent's dashboard saves a change.

import { getState, setState } from "./store";

export type AgentActivity = { id: string; agentId: string; at: number; area: string; text: string };

const KEY = "agentActivity";
const MAX = 3000;

type Row = Record<string, unknown>;

// Only these saves are worth listing (everything else an agent's screen saves is housekeeping).
const AREAS: Record<string, string> = {
  vouchers: "Vouchers",
  voucherBatches: "Voucher batches",
  activeUsers: "Customers",
  packages: "Packages",
  agents: "Profile",
  agentTickets: "Support tickets",
  agentEmails: "Emails",
  agentSmsLog: "SMS",
  agentCollections: "Collections",
  agentPayments: "Payments",
  approvalRequests: "Requests to you",
  routers: "Routers",
  accessPoints: "Access points",
};
// Fields that change by themselves (not something the agent did).
const NOISE = new Set(["lastLogin", "lastActive", "lastSeen", "updatedAt", "devices", "walletBalance", "pendingCommission", "earnedCommission"]);

export function recordAgentActivity(agentId: string, area: string, text: string, at = Date.now()) {
  const list = getState(KEY)?.value;
  const rows = Array.isArray(list) ? (list as AgentActivity[]) : [];
  const entry: AgentActivity = { id: `aa-${at}-${Math.random().toString(36).slice(2, 7)}`, agentId, at, area, text };
  setState(KEY, [entry, ...rows].slice(0, MAX), "server");
}

const idOf = (r: Row) => String(r?.id ?? r?.code ?? "");
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function byPackage(rows: Row[]) {
  const counts = new Map<string, number>();
  rows.forEach((r) => counts.set(String(r.packageName ?? "?"), (counts.get(String(r.packageName ?? "?")) ?? 0) + 1));
  return [...counts].map(([p, n]) => `${p} × ${n}`).join(", ");
}

/** Describe what an agent's save changed; nothing is recorded when nothing really changed. */
export function noteAgentSave(agentId: string, key: string, before: unknown, after: unknown) {
  const area = AREAS[key];
  if (!area || !Array.isArray(after)) return;
  const old = new Map((Array.isArray(before) ? (before as Row[]) : []).map((r) => [idOf(r), r]));
  const now = new Map((after as Row[]).map((r) => [idOf(r), r]));
  const added = [...now.keys()].filter((k) => k && !old.has(k)).map((k) => now.get(k)!);
  const removed = [...old.keys()].filter((k) => k && !now.has(k)).map((k) => old.get(k)!);
  const changed = [...now.keys()].filter((k) => old.has(k) && JSON.stringify(old.get(k)) !== JSON.stringify(now.get(k)));
  const lines: string[] = [];

  if (key === "vouchers") {
    if (added.length) lines.push(`Created ${plural(added.length, "voucher")} (${byPackage(added)})`);
    const sold = changed.filter((k) => old.get(k)!.status !== "Used" && now.get(k)!.status === "Used").map((k) => now.get(k)!);
    if (sold.length) lines.push(`Marked ${plural(sold.length, "voucher")} as sold (${byPackage(sold)})`);
    const edited = changed.length - sold.length;
    if (edited > 0) lines.push(`Edited ${plural(edited, "voucher")}`);
    if (removed.length) lines.push(`Deleted ${plural(removed.length, "voucher")} (${byPackage(removed)})`);
  } else if (key === "agents") {
    const mine = (r: unknown) => (r as Row | undefined) ?? {};
    const a = mine(old.get(agentId));
    const b = mine(now.get(agentId));
    const fields = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((f) => !NOISE.has(f) && JSON.stringify(a[f]) !== JSON.stringify(b[f]));
    if (fields.length) lines.push(`Updated their details (${fields.slice(0, 5).join(", ")}${fields.length > 5 ? ", …" : ""})`);
  } else {
    const parts = [added.length && `${added.length} added`, changed.length && `${changed.length} changed`, removed.length && `${removed.length} removed`].filter(Boolean);
    if (parts.length) lines.push(`${area}: ${parts.join(", ")}`);
  }
  lines.forEach((text) => recordAgentActivity(agentId, area, text));
}
