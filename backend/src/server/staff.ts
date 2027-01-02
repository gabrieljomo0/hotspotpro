// System users: people the owner adds under Settings > System Users. They sign in with the password
// the owner set and use the normal admin dashboard, but only:
//  - what their role allows (Administrator, Manager, Technician, Financial, Client, Customer Support), as
//    switched on or off per role by the owner under Settings → Roles ("rolePermissions");
//  - for the sites and routers they were given (unless they have "All sites").
// The server checks both on every request, and filters every saved list down to their sites/routers
// on read; when they save a list, the rows they cannot see are kept as they were.

import { ownerId } from "./voucherSide";
import type { Session } from "./auth";
import { getState } from "./store";

type Row = Record<string, unknown> & { id?: string };

export type StaffRole = "administrator" | "manager" | "technician" | "financial" | "client" | "customer-support";

export type StaffRow = {
  id: string;
  name?: string;
  email?: string;
  phone?: string;
  password?: string | null;
  accessRoleKey?: string;
  status?: string;
  isOwner?: boolean;
  allSites?: boolean;
  siteIds?: string[];
  routerIps?: string[];
};

/** Older role names from the first version of System Users. */
const ALIASES: Record<string, StaffRole> = { "network-technician": "technician", "finance-sales": "financial", employee: "manager" };
const ROLES = new Set<StaffRole>(["administrator", "manager", "technician", "financial", "client", "customer-support"]);

export function staffRoleOf(row: Pick<StaffRow, "accessRoleKey"> | null | undefined): StaffRole {
  const key = String(row?.accessRoleKey ?? "");
  const role = (ALIASES[key] ?? key) as StaffRole;
  return ROLES.has(role) ? role : "customer-support"; // an unknown or custom role gets the least
}

export const STAFF_ROLE_NAMES: Record<StaffRole, string> = {
  administrator: "Administrator",
  manager: "Manager",
  technician: "Technician",
  financial: "Financial",
  // A client sees themselves as the admin of their sites.
  client: "Admin",
  "customer-support": "Customer Support",
};

/**
 * The role name a system user sees (top bar, messages). The owner can rename a role under Settings →
 * Roles (saved as rolePermissions._names); only the name changes, never what the role may do.
 */
export function staffRoleName(role: StaffRole): string {
  const names = (getState("rolePermissions")?.value as { _names?: Record<string, unknown> } | undefined)?._names;
  const custom = names?.[role];
  return typeof custom === "string" && custom.trim() ? custom.trim().slice(0, 40) : STAFF_ROLE_NAMES[role];
}

/** The signed-in system user's row in the current business, or null if removed / switched off. */
export function staffOf(session: Session | null | undefined): StaffRow | null {
  if (!session?.st) return null;
  const list = getState("systemUsers")?.value;
  const row = Array.isArray(list) ? (list as StaffRow[]).find((u) => u?.id === session.sub) : undefined;
  if (!row || row.isOwner || row.status === "Suspended" || !row.password) return null;
  return row;
}

// ---- where they may work ----------------------------------------------------

/** `agent`: an agent, who sees of the vouchers only what is theirs; `team`: also what other agents on their routers made. */
export type Scope = { all: true } | { all: false; sites: Set<string>; routers: Set<string>; agent?: { id: string; team: Set<string> } };

const routersList = () => {
  const v = getState("routers")?.value;
  return Array.isArray(v) ? (v as Row[]) : [];
};

export function scopeOf(row: StaffRow): Scope {
  if (row.allSites || staffRoleOf(row) === "administrator") return { all: true };
  const sites = new Set((row.siteIds ?? []).map(String));
  const routers = new Set((row.routerIps ?? []).map(String));
  // Every router in their sites, and the site of every router they were given (so it shows up).
  for (const r of routersList()) {
    const ip = String(r?.ip ?? "");
    const site = r?.siteId ? String(r.siteId) : "";
    if (site && sites.has(site)) routers.add(ip);
  }
  for (const r of routersList()) if (routers.has(String(r?.ip ?? "")) && r?.siteId) sites.add(String(r.siteId));
  return { all: false, sites, routers };
}

const touches = (ips: unknown, scope: Extract<Scope, { all: false }>) =>
  Array.isArray(ips) && (ips.length === 0 || ips.some((ip) => scope.routers.has(String(ip))));

/** Lists that belong to sites/routers, and how to tell whether a row is one of theirs. */
type Ctx = { batches: Set<string>; packages: Set<string>; agents?: Set<string>; me?: string; /** An agent's own voucher codes. */ codes?: Set<string>; /** For an agent: every batch by its id. */ batch?: Map<string, Row> };

/**
 * Whose vouchers they are. Made by an agent, or pushed to one: that agent's, also on the way to the revenue. Everything
 * else is the business's own, also when it is for a router an agent works on.
 */
function agentOwns(row: Row, agent: { id: string; team: Set<string> }, batch?: Row): boolean {
  // One made by, or given to, one agent is only theirs, whatever happened to its batch.
  if (row.code && row.agentId && row.agentId !== ownerId()) return row.agentId === agent.id || agent.team.has(String(row.agentId));
  const pushed = (row.assignedAgentIds ?? (batch ?? (row.soldBatch as Row | undefined))?.assignedAgentIds) as unknown;
  const mine = (id: unknown) => id === agent.id || agent.team.has(String(id ?? ""));
  return mine(row.agentId) || (Array.isArray(pushed) && pushed.some(mine));
}

function visibleRow(key: string, row: Row, scope: Extract<Scope, { all: false }>, ctx: Ctx): boolean {
  switch (key) {
    // System users only (see STAFF_SCOPED_KEYS): agents on their routers, and what belongs to those agents.
    case "agents":
      return row.isDefault === true || (!!row.routerIp && scope.routers.has(String(row.routerIp))) || (Array.isArray(row.routerIps) && row.routerIps.some((ip) => scope.routers.has(String(ip))));
    case "agentCollections":
    case "agentPayments":
    case "agentTickets":
    case "agentSmsLog":
    case "agentEmails":
    case "agentVoucherAlertLog":
    case "approvalRequests":
      return !!row.agentId && !!ctx.agents?.has(String(row.agentId));
    // Activity: what they did themselves, and what the agents on their routers did (the server stamps "by").
    case "activityLog": {
      const by = String(row.by ?? "");
      // Voucher logins the server noted, on routers they look after.
      if (by === "system") return !!row.routerIp && scope.routers.has(String(row.routerIp));
      return (!!ctx.me && by === `staff:${ctx.me}`) || (by.startsWith("agent:") && !!ctx.agents?.has(by.slice(6)));
    }
    case "alertEvents":
      return !row.agentId || !!ctx.agents?.has(String(row.agentId));
    case "pppoeCustomers":
    case "ipBindings":
      return !!row.routerIp && scope.routers.has(String(row.routerIp));
    case "installDispatches":
      return !!row.siteId && scope.sites.has(String(row.siteId));
    case "routerTrash": {
      const r = (row.router ?? {}) as Row;
      return scope.routers.has(String(r.ip ?? ""));
    }
    case "routers":
      return scope.routers.has(String(row.ip ?? ""));
    case "businessLocations":
      return scope.sites.has(String(row.id ?? ""));
    case "accessPoints":
      return (!!row.routerIp && scope.routers.has(String(row.routerIp))) || (!!row.siteId && scope.sites.has(String(row.siteId)));
    case "activeUsers":
      // An agent: the customers on their own vouchers, not everyone on the router.
      if (scope.agent) return !!ctx.codes?.has(String(row.voucherUsername ?? "").trim().toLowerCase());
      return !!row.routerIp && scope.routers.has(String(row.routerIp));
    case "packages":
      return row.applyToAllSites === true || (!!row.applySiteId && scope.sites.has(String(row.applySiteId))) || touches(row.routerIps, scope);
    case "voucherBatches":
      if (scope.agent) return agentOwns(row, scope.agent);
      return touches(row.routerIps, scope);
    case "voucherPresets":
      return touches(row.routerIps, scope);
    case "salesHistory":
      if (scope.agent) return agentOwns(row, scope.agent, ctx.batch?.get(String(row.batchId ?? "")));
      // Its batch may be gone: the record kept the batch's routers.
      if (row.soldBatch) return touches((row.soldBatch as Row).routerIps, scope);
      return row.batchId ? ctx.batches.has(String(row.batchId)) : ctx.packages.has(String(row.packageName ?? ""));
    case "voucherTrash": {
      // An agent: what was deleted of their own.
      if (!scope.agent) return true;
      const { agent } = scope, batch = row.batch as Row | undefined;
      return (!!batch && agentOwns(batch, agent)) || (Array.isArray(row.vouchers) && (row.vouchers as Row[]).some((v) => agentOwns(v, agent, batch ?? ctx.batch?.get(String(v.batchId ?? "")))));
    }
    case "vouchers":
      if (scope.agent) return agentOwns(row, scope.agent, ctx.batch?.get(String(row.batchId ?? "")));
      return row.batchId ? ctx.batches.has(String(row.batchId)) : ctx.packages.has(String(row.packageName ?? ""));
    default:
      return true;
  }
}

export const SCOPED_KEYS = new Set(["routers", "businessLocations", "accessPoints", "activeUsers", "packages", "voucherBatches", "voucherPresets", "vouchers", "voucherTrash", "salesHistory"]);
/** More lists a system user with some sites / routers sees only their part of (agents keep their own rules above). */
export const STAFF_SCOPED_KEYS = new Set([
  ...SCOPED_KEYS,
  "agents",
  "agentCollections",
  "agentPayments",
  "agentTickets",
  "agentSmsLog",
  "agentEmails",
  "agentVoucherAlertLog",
  "approvalRequests",
  "alertEvents",
  "pppoeCustomers",
  "ipBindings",
  "installDispatches",
  "routerTrash",
  "activityLog",
]);
const idOf = (key: string, r: Row) => String((key === "routers" ? r?.ip : r?.id ?? r?.code) ?? "");

function context(scope: Extract<Scope, { all: false }>, me?: string): Ctx {
  const list = (k: string) => {
    const v = getState(k)?.value;
    return Array.isArray(v) ? (v as Row[]) : [];
  };
  const batchesSeen = new Set(list("voucherBatches").filter((b) => visibleRow("voucherBatches", b, scope, { batches: new Set(), packages: new Set() })).map((b) => String(b.id)));
  const batchById = new Map(list("voucherBatches").map((b) => [String(b?.id), b]));
  const none: Ctx = { batches: new Set<string>(), packages: new Set<string>() };
  return {
    batches: batchesSeen,
    packages: new Set(list("packages").filter((p) => visibleRow("packages", p, scope, none)).map((p) => String(p.name ?? ""))),
    agents: new Set(list("agents").filter((a) => visibleRow("agents", a, scope, none)).map((a) => String(a.id))),
    me,
    ...(scope.agent ? { batch: batchById, codes: new Set(list("vouchers").filter((v) => v?.code && agentOwns(v, scope.agent!, batchById.get(String(v.batchId ?? "")))).map((v) => String(v.code).trim().toLowerCase())) } : {}),
  };
}

/**
 * An agent works on their own router only (one router per agent), plus any extra routers the owner
 * gave them (routerIps on the agent). They see the site of those routers, but not its other routers.
 * Of the vouchers, their customers and sales they see their own: made by them or pushed to them. With "See team
 * sales" also those of the other agents on the same routers. Never the business's own.
 * The owner's built-in agent (isDefault) is the owner, so it is not limited.
 */
export function agentScope(session: Session | null | undefined): Scope | null {
  if (session?.role !== "agent") return null;
  const list = getState("agents")?.value;
  const agent = Array.isArray(list) ? (list as Row[]).find((a) => a?.id === session.sub) : undefined;
  if (!agent || agent.isDefault === true) return { all: true };
  const routers = new Set<string>();
  if (agent.routerIp) routers.add(String(agent.routerIp));
  if (Array.isArray(agent.routerIps)) for (const ip of agent.routerIps) if (ip) routers.add(String(ip));
  const sites = new Set<string>();
  for (const r of routersList()) if (routers.has(String(r?.ip ?? "")) && r?.siteId) sites.add(String(r.siteId));
  // The owner's own profile is no team member: its vouchers are the business's.
  const team = new Set((agent.permissions as Record<string, unknown> | undefined)?.["sales.viewTeam"] === "Allowed"
    ? (list as Row[]).filter((a) => a?.id && a.id !== agent.id && a.isDefault !== true && [a.routerIp, ...(Array.isArray(a.routerIps) ? a.routerIps : [])].some((ip) => ip && routers.has(String(ip)))).map((a) => String(a.id))
    : []);
  return { all: false, sites, routers, agent: { id: String(agent.id), team } };
}

/** A saved list as someone with this scope may see it. */
export function filterByScope(scope: Scope, key: string, value: unknown): unknown {
  if (scope.all || !SCOPED_KEYS.has(key) || !Array.isArray(value)) return value;
  const ctx = context(scope);
  const rows = (value as Row[]).filter((r) => r && visibleRow(key, r, scope, ctx));
  // Who is online on the router: an agent gets their own customers only.
  if (key === "routers" && scope.agent) return rows.map((r) => (Array.isArray(r.liveUsers) ? { ...r, liveUsers: r.liveUsers.filter((u) => ctx.codes!.has(String(u).trim().toLowerCase())) } : r));
  return rows;
}

/** A saved list as this system user may see it. */
export function filterForStaff(row: StaffRow, key: string, value: unknown): unknown {
  if (key === "systemUsers" && Array.isArray(value)) return (value as StaffRow[]).filter((u) => u && staffMayManage(row, u));
  if (!STAFF_SCOPED_KEYS.has(key) || !Array.isArray(value)) return value;
  const scope = scopeOf(row);
  if (scope.all) return value;
  const ctx = context(scope, row.id);
  return (value as Row[]).filter((r) => r && visibleRow(key, r, scope, ctx));
}

/**
 * A list a system user saves: rows they cannot see stay as stored (they cannot change or delete
 * them), and a package's or batch's routers outside their scope are kept.
 */
export function mergeForStaff(row: StaffRow, key: string, incoming: unknown, stored: unknown): unknown {
  if (key === "systemUsers" && Array.isArray(incoming)) return limitStaffUsers(row, incoming as StaffRow[], stored);
  return mergeByScope(scopeOf(row), key, incoming, stored, STAFF_SCOPED_KEYS, row.id);
}

/**
 * A row a system user with some routers saves: it must stay on their routers / sites. A change that
 * would move it elsewhere is undone, and a new row for someone else's router is not saved.
 */
function keepInScope(key: string, row: Row, before: Row | undefined, scope: Extract<Scope, { all: false }>): Row | null {
  const inRouters = (ip: unknown) => !ip || scope.routers.has(String(ip));
  const inSites = (id: unknown) => !id || scope.sites.has(String(id));
  switch (key) {
    case "packages": {
      const out = { ...row };
      if (out.applyToAllSites === true) {
        // Their own package for "all sites" means all of THEIR routers.
        out.applyToAllSites = false;
        if (!Array.isArray(out.routerIps) || !out.routerIps.length) out.routerIps = [...scope.routers];
      }
      if (!inSites(out.applySiteId)) out.applySiteId = before && inSites(before.applySiteId) ? before.applySiteId : null;
      if (Array.isArray(out.routerIps) && !before) {
        const ips = (out.routerIps as unknown[]).filter((ip) => scope.routers.has(String(ip)));
        // Made only for routers that are not theirs: not saved.
        if (out.routerIps.length && !ips.length && !out.applySiteId) return null;
        out.routerIps = ips;
      }
      return out;
    }
    case "voucherBatches":
    case "voucherPresets":
      if (!before && Array.isArray(row.routerIps)) {
        const ips = (row.routerIps as unknown[]).filter((ip) => scope.routers.has(String(ip)));
        return row.routerIps.length && !ips.length ? null : { ...row, routerIps: ips };
      }
      return row;
    case "agents": {
      if (row.isDefault === true) return row;
      const out = { ...row };
      if (!inRouters(out.routerIp)) {
        if (!before) return null;
        out.routerIp = before.routerIp;
      }
      if (Array.isArray(out.routerIps)) {
        const outsideBefore = Array.isArray(before?.routerIps) ? (before!.routerIps as unknown[]).filter((ip) => !scope.routers.has(String(ip))) : [];
        out.routerIps = [...new Set([...(out.routerIps as unknown[]).filter((ip) => scope.routers.has(String(ip))), ...outsideBefore])];
      }
      return out;
    }
    case "activeUsers":
    case "pppoeCustomers":
    case "ipBindings":
    case "accessPoints":
      if (!inRouters(row.routerIp)) return before ? { ...row, routerIp: before.routerIp } : null;
      return row;
    case "routers":
      // A router they add for a site that is not theirs goes in without a site (it is added to their routers).
      if (!inSites(row.siteId)) return before ? { ...row, siteId: before.siteId } : { ...row, siteId: null };
      return row;
    case "installDispatches":
      if (!inSites(row.siteId)) return before ? { ...row, siteId: before.siteId } : null;
      return row;
    default:
      return row;
  }
}

// ---- system users managed by a system user ----------------------------------

/** Whether a system user (not an Administrator) may see and change another system user. */
function staffMayManage(editor: StaffRow, target: StaffRow): boolean {
  if (staffRoleOf(editor) === "administrator") return true;
  if (target.isOwner) return false;
  if (target.id === editor.id) return true; // they see themselves (changes to their own row are not kept)
  if (staffRoleOf(target) === "administrator") return false;
  const mine = scopeOf(editor);
  if (mine.all) return true;
  const theirs = scopeOf(target);
  if (theirs.all) return false;
  // Every router and site of theirs must be one of the editor's (and they must have at least one).
  return (theirs.routers.size > 0 || theirs.sites.size > 0) && [...theirs.routers].every((ip) => mine.routers.has(ip)) && [...theirs.sites].every((id) => mine.sites.has(id));
}

/**
 * A system user who is not an Administrator saves the System users list: they can add and change only
 * people inside their own routers / sites, never make anyone an Administrator or give "All sites"
 * beyond their own, and never change themselves. Everyone else stays as stored.
 */
function limitStaffUsers(editor: StaffRow, incoming: StaffRow[], stored: unknown): StaffRow[] {
  if (staffRoleOf(editor) === "administrator") return incoming;
  const old = Array.isArray(stored) ? (stored as StaffRow[]) : [];
  const oldById = new Map(old.map((u) => [u?.id, u]));
  const mine = scopeOf(editor);
  const locked = old.filter((u) => u && (u.id === editor.id || !staffMayManage(editor, u)));
  const lockedIds = new Set(locked.map((u) => u.id));
  const fit = (u: StaffRow): StaffRow | null => {
    if (!u || lockedIds.has(u.id) || u.isOwner) return null;
    const role = staffRoleOf(u) === "administrator" ? (oldById.get(u.id)?.accessRoleKey ?? "manager") : u.accessRoleKey;
    const clean: StaffRow = { ...u, accessRoleKey: role, isOwner: false };
    if (!mine.all) {
      clean.allSites = false;
      clean.siteIds = (u.siteIds ?? []).filter((id) => mine.sites.has(String(id)));
      clean.routerIps = (u.routerIps ?? []).filter((ip) => mine.routers.has(String(ip)));
      // None of their routers left: not kept (a user with no routers would see nothing).
      if (!clean.siteIds.length && !clean.routerIps.length) return null;
    }
    return clean;
  };
  const kept = incoming.map(fit).filter((u): u is StaffRow => !!u);
  const keptIds = new Set(kept.map((u) => u.id));
  // Stored people they may not touch come back in their old place in the list.
  return [...locked.filter((u) => !keptIds.has(u.id)), ...kept];
}

export function mergeByScope(scope: Scope, key: string, incoming: unknown, stored: unknown, keys: Set<string> = SCOPED_KEYS, me?: string): unknown {
  if (!keys.has(key) || !Array.isArray(incoming)) return incoming;
  if (scope.all) return incoming;
  const ctx = context(scope, me);
  const old = Array.isArray(stored) ? (stored as Row[]) : [];
  const oldById = new Map(old.map((r) => [idOf(key, r), r]));
  const hidden = old.filter((r) => r && !visibleRow(key, r, scope, ctx));
  const hiddenIds = new Set(hidden.map((r) => idOf(key, r)));
  // A system user (me) cannot change what is shared with every site (an all-sites package) either.
  const shared = (r: Row | undefined) => !!me && key === "packages" && r?.applyToAllSites === true;
  const locked = old.filter((r) => r && !hiddenIds.has(idOf(key, r)) && shared(r));
  const lockedIds = new Set(locked.map((r) => idOf(key, r)));
  const out = (incoming as Row[])
    .filter((r) => r && !hiddenIds.has(idOf(key, r)) && !lockedIds.has(idOf(key, r)))
    .map((r): Row | null => {
      const before = oldById.get(idOf(key, r));
      let row = r;
      // A batch an agent makes is their own, and it is the owner who pushes batches.
      if (scope.agent && key === "voucherBatches") row = r = before ? { ...r, agentId: before.agentId, assignedAgentIds: before.assignedAgentIds } : { ...r, agentId: scope.agent.id, assignedAgentIds: [] };
      if (before && Array.isArray(before.routerIps) && Array.isArray(r.routerIps)) {
        const outside = (before.routerIps as unknown[]).filter((ip) => !scope.routers.has(String(ip)));
        const inside = (r.routerIps as unknown[]).filter((ip) => scope.routers.has(String(ip)));
        row = { ...r, routerIps: [...new Set([...inside, ...outside])] };
      }
      return me ? keepInScope(key, row, before, scope) : row;
    })
    .filter((r): r is Row => !!r);
  return [...locked, ...out, ...hidden];
}

/**
 * A system user with some routers who sets up routers adds a new one: it becomes one of theirs, so
 * it shows on their dashboard straight away. Returns the new list of system users, or null if nothing changes.
 */
export function giveNewRoutersTo(row: StaffRow, savedRouters: unknown, storedRouters: unknown, users: unknown): StaffRow[] | null {
  if (scopeOf(row).all || !has(row, "routers") || !Array.isArray(savedRouters) || !Array.isArray(users)) return null;
  const before = new Set((Array.isArray(storedRouters) ? (storedRouters as Row[]) : []).map((r) => String(r?.ip ?? "")));
  const added = (savedRouters as Row[]).map((r) => String(r?.ip ?? "")).filter((ip) => ip && !before.has(ip));
  if (!added.length) return null;
  return (users as StaffRow[]).map((u) => (u?.id === row.id ? { ...u, routerIps: [...new Set([...(u.routerIps ?? []), ...added])] } : u));
}

/** Whether one voucher is on a system user's routers (as the Vouchers list would show it). */
export function staffMaySeeVoucher(row: StaffRow, voucher: Row, past = false): boolean {
  const out = filterForStaff(row, past ? "salesHistory" : "vouchers", [voucher]);
  return Array.isArray(out) && out.length === 1;
}

/** The agents a system user may see and message (null = every agent). */
export function staffAgentIds(row: StaffRow | null): Set<string> | null {
  if (!row) return null;
  const scope = scopeOf(row);
  if (scope.all) return null;
  return context(scope).agents ?? new Set();
}

export function staffMayUseRouter(row: StaffRow, ip: string) {
  const scope = scopeOf(row);
  return scope.all || scope.routers.has(ip);
}

// ---- what they may do -------------------------------------------------------

/**
 * What a role may do. The owner switches each one on or off per role (Settings → Roles, saved as
 * "rolePermissions"); the defaults below apply until they do. Administrator always has everything.
 * Technical work (routers, commands) and the payment gateway stay with Administrator and Technician
 * unless the owner switches them on for another role.
 */
export type Perm =
  | "money" | "packages" | "vouchers" | "agents" | "gateway"
  | "customers"
  | "routers" | "commands" | "sync"
  | "settings" | "users";
export const PERMS: Perm[] = ["money", "packages", "vouchers", "agents", "gateway", "customers", "routers", "commands", "sync", "settings", "users"];
type Perms = Record<Perm, boolean>;
const p = (...on: Perm[]): Perms => Object.fromEntries(PERMS.map((k) => [k, on.includes(k)])) as Perms;
export const DEFAULT_ROLE_PERMS: Record<Exclude<StaffRole, "administrator">, Perms> = {
  manager: p("money", "packages", "vouchers", "agents", "customers", "sync"),
  // A client runs the WiFi business at their sites; routers and the gateway stay with the owner.
  client: p("money", "packages", "vouchers", "agents", "customers", "sync"),
  technician: p("routers", "commands", "customers", "sync"),
  financial: p("money", "packages", "vouchers", "agents", "sync"),
  "customer-support": p("vouchers", "customers"),
};

export function rolePerms(role: StaffRole): Perms {
  if (role === "administrator") return p(...PERMS);
  const saved = (getState("rolePermissions")?.value ?? {}) as Record<string, Partial<Perms> | undefined>;
  const mine = saved[role] ?? {};
  // Only known switches count (an older saved list may have other names).
  const known = Object.fromEntries(Object.entries(mine).filter(([k, v]) => (PERMS as string[]).includes(k) && typeof v === "boolean"));
  return { ...DEFAULT_ROLE_PERMS[role], ...known };
}
/**
 * What this system user may do. Settings and the payment gateway are for the whole business (every
 * site), so they only count for someone with All sites: a user with some routers never changes them.
 */
export const staffPerms = (row: StaffRow): Perms => {
  const perms = rolePerms(staffRoleOf(row));
  if (scopeOf(row).all) return perms;
  return { ...perms, settings: false, gateway: false };
};
const has = (row: StaffRow, perm: Perm) => staffPerms(row)[perm];

/** Who may do what: system users and role permissions. */
const PEOPLE_KEYS = new Set(["systemUsers", "rolePermissions"]);
/** Where online payments go and how agents are paid out. */
const GATEWAY_KEYS = new Set(["paymentSettings", "paymentAccounts", "commissionSettings", "agentPayoutSchedule"]);
/** Other saved settings: the owner's, or someone allowed "settings". */
const OWNER_KEYS = new Set([
  "subscription", "smsSettings", "whatsappSettings", "domainSettings",
  "branding", "region", "notificationSettings", "hotspotPolicySettings", "communityLinks", "winbackSettings", "loyaltySettings", "revenueSettings", "senderNames", "agentPermissionDefaults", "agentSettingsDefaults", "agentSummaries", "agentSummarySent", "agentActivity",
]);
/** Router and site set-up. */
const NETWORK_KEYS = new Set([
  "routers", "businessLocations", "accessPoints", "ipBindings", "masterPortal", "captivePortalConfigs", "routerConfigs", "hotspotSettings",
  "routerSettings", "routerCleanup", "userConnectionState", "routerAlertState",
]);
export const PACKAGE_KEYS = new Set(["packages", "deletedPackages", "packageTemplates"]);
export const VOUCHER_KEYS = new Set(["vouchers", "voucherBatches", "voucherPresets", "voucherTrash", "voucherCleanup"]);
export const AGENT_KEYS = new Set(["agents", "agentCollections", "agentPayments", "approvalRequests"]);
/** Router actions without set-up rights: helping customers, and sending what is sold to the router. */
const SUPPORT_ACTIONS = new Set(["kick-user", "block-user", "unblock-user"]);
const SELLING_ACTIONS = new Set(["sync-packages", "sync-vouchers", "sync-files", "push-to-router", "sync-time"]);

const NO = (role: StaffRole) => `Your role (${staffRoleName(role)}) cannot do this. Ask the business owner.`;

function canWriteKey(row: StaffRow, key: string): boolean {
  if (key === "subscription") return false;
  if (staffRoleOf(row) === "administrator") return true;
  // What each role may do is the owner's (or an Administrator's) to set: anyone else could give themselves more.
  if (key === "rolePermissions") return false;
  if (PEOPLE_KEYS.has(key)) return has(row, "users");
  if (GATEWAY_KEYS.has(key)) return has(row, "gateway");
  if (OWNER_KEYS.has(key)) return has(row, "settings");
  // Router status and connection lists update as routers check in, so every role saves them (the
  // router's own settings are kept as stored for roles without set-up rights, see access.ts).
  if (key === "routers" || key === "userConnectionState" || key === "routerAlertState") return true;
  if (NETWORK_KEYS.has(key)) return has(row, "routers");
  if (PACKAGE_KEYS.has(key)) return has(row, "packages");
  if (VOUCHER_KEYS.has(key)) return has(row, "vouchers");
  if (AGENT_KEYS.has(key)) return has(row, "agents");
  return true; // activity log, alerts and other shared lists
}

export function staffCanRead(row: StaffRow, key: string): boolean {
  if (key === "subscription") return staffRoleOf(row) === "administrator";
  if (key === "systemUsers") return has(row, "users");
  if (key === "networkMap") return false; // read through /api/routers/map, one of their routers at a time
  if (key === "paymentSettings") return has(row, "gateway");
  return true;
}

/** Roles that set up routers and sites. */
export function staffConfigures(row: StaffRow) {
  return has(row, "routers");
}

export function staffCanWrite(row: StaffRow, key: string): boolean {
  return canWriteKey(row, key);
}

/** Why a system user cannot make this request, or null. Saved lists are checked in access.ts. */
export function staffBlock(row: StaffRow, method: string, pathname: string, body?: unknown): string | null {
  const role = staffRoleOf(row);
  const admin = role === "administrator";
  const reading = method === "GET" || method === "HEAD";
  // Never: the owner's own password and account, the platform area, Client Sites, wiping data.
  // Seeing whether the subscription is active is fine (the dashboard shows it); renewing it is the owner's.
  if (pathname === "/api/access" && method === "GET") return null;
  if (/^\/api\/(super|installer|access)(\/|$)/.test(pathname)) return NO(role);
  if (/^\/api\/auth\/(password|register|setup)(\/|$)/.test(pathname)) return "Only the business owner can change the account password.";
  if (/^\/api\/business\/(installer-support|profile)(\/|$)/.test(pathname) && !reading && !admin) return NO(role);
  if (pathname === "/api/state" && method === "DELETE") return NO(role);
  if (pathname.startsWith("/api/events") && !admin) return NO(role);
  const money = /^\/api\/(payments|reports)(\/|$)/.test(pathname);
  if (money && !has(row, "money")) return NO(role);
  if (/^\/api\/payments\/info(\/|$)/.test(pathname) && !has(row, "gateway")) return NO(role);
  if (method === "POST" && (pathname === "/api/provision" || pathname === "/api/routers/winbox-arm") && !has(row, "routers")) return NO(role);
  // Router actions: only on their routers, and only what their role does.
  if (/^\/api\/routers\//.test(pathname)) {
    const b = (body && typeof body === "object" ? body : {}) as { ip?: unknown; action?: unknown };
    const ip = reading ? "" : String(b.ip ?? "");
    if (ip && !staffMayUseRouter(row, ip)) return "This router is not one of yours.";
    if (pathname === "/api/routers/jobs" && method === "POST") {
      const action = typeof b.action === "string" ? b.action : "";
      const allowed =
        has(row, "commands") ||
        (SELLING_ACTIONS.has(action) && has(row, "sync")) ||
        (SUPPORT_ACTIONS.has(action) && has(row, "customers"));
      if (!allowed) return action ? NO(role) : "Running commands on the router is not available for your role.";
    }
  }
  return null;
}

/** A router asked about in the query string (?ip=) that is not one of theirs. */
export function staffQueryRouterBlock(row: StaffRow, url: URL): string | null {
  if (!url.pathname.startsWith("/api/routers/")) return null;
  const ip = url.searchParams.get("ip");
  return ip && !staffMayUseRouter(row, ip) ? "This router is not one of yours." : null;
}

/** Payments ledger rows for their routers only. */
export function staffPaymentFilter(row: StaffRow | null) {
  if (!row) return () => true;
  const scope = scopeOf(row);
  if (scope.all) return () => true;
  return (p: { routerIp?: string | null }) => !!p.routerIp && scope.routers.has(p.routerIp);
}
