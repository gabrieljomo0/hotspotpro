// System users: people the owner adds under Settings > System Users. They sign in with the password
// the owner set and use the normal admin dashboard, but only:
//  - what their role allows (Administrator, Manager, Technician, Financial, Client, Customer Support);
//  - for the sites and routers they were given (unless they have "All sites").
// The server checks both on every request, and filters every saved list down to their sites/routers
// on read; when they save a list, the rows they cannot see are kept as they were.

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
  client: "Client",
  "customer-support": "Customer Support",
};

/** The signed-in system user's row in the current business, or null if removed / switched off. */
export function staffOf(session: Session | null | undefined): StaffRow | null {
  if (!session?.st) return null;
  const list = getState("systemUsers")?.value;
  const row = Array.isArray(list) ? (list as StaffRow[]).find((u) => u?.id === session.sub) : undefined;
  if (!row || row.isOwner || row.status === "Suspended" || !row.password) return null;
  return row;
}

// ---- where they may work ----------------------------------------------------

export type Scope = { all: true } | { all: false; sites: Set<string>; routers: Set<string> };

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
function visibleRow(key: string, row: Row, scope: Extract<Scope, { all: false }>, ctx: { batches: Set<string>; packages: Set<string> }): boolean {
  switch (key) {
    case "routers":
      return scope.routers.has(String(row.ip ?? ""));
    case "businessLocations":
      return scope.sites.has(String(row.id ?? ""));
    case "accessPoints":
      return (!!row.routerIp && scope.routers.has(String(row.routerIp))) || (!!row.siteId && scope.sites.has(String(row.siteId)));
    case "activeUsers":
      return !!row.routerIp && scope.routers.has(String(row.routerIp));
    case "packages":
      return row.applyToAllSites === true || (!!row.applySiteId && scope.sites.has(String(row.applySiteId))) || touches(row.routerIps, scope);
    case "voucherBatches":
    case "voucherPresets":
      return touches(row.routerIps, scope);
    case "vouchers":
      return row.batchId ? ctx.batches.has(String(row.batchId)) : ctx.packages.has(String(row.packageName ?? ""));
    default:
      return true;
  }
}

export const SCOPED_KEYS = new Set(["routers", "businessLocations", "accessPoints", "activeUsers", "packages", "voucherBatches", "voucherPresets", "vouchers"]);
const idOf = (key: string, r: Row) => String((key === "routers" ? r?.ip : r?.id ?? r?.code) ?? "");

function context(scope: Extract<Scope, { all: false }>) {
  const list = (k: string) => {
    const v = getState(k)?.value;
    return Array.isArray(v) ? (v as Row[]) : [];
  };
  const none = { batches: new Set<string>(), packages: new Set<string>() };
  return {
    batches: new Set(list("voucherBatches").filter((b) => visibleRow("voucherBatches", b, scope, none)).map((b) => String(b.id))),
    packages: new Set(list("packages").filter((p) => visibleRow("packages", p, scope, none)).map((p) => String(p.name ?? ""))),
  };
}

/**
 * An agent works on their own router only (one router per agent), plus any extra routers the owner
 * gave them (routerIps on the agent). They see the site of those routers, but not its other routers.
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
  return { all: false, sites, routers };
}

/** A saved list as someone with this scope may see it. */
export function filterByScope(scope: Scope, key: string, value: unknown): unknown {
  if (scope.all || !SCOPED_KEYS.has(key) || !Array.isArray(value)) return value;
  const ctx = context(scope);
  return (value as Row[]).filter((r) => r && visibleRow(key, r, scope, ctx));
}

/** A saved list as this system user may see it. */
export function filterForStaff(row: StaffRow, key: string, value: unknown): unknown {
  if (!SCOPED_KEYS.has(key) || !Array.isArray(value)) return value;
  const scope = scopeOf(row);
  if (scope.all) return value;
  const ctx = context(scope);
  return (value as Row[]).filter((r) => r && visibleRow(key, r, scope, ctx));
}

/**
 * A list a system user saves: rows they cannot see stay as stored (they cannot change or delete
 * them), and a package's or batch's routers outside their scope are kept.
 */
export function mergeForStaff(row: StaffRow, key: string, incoming: unknown, stored: unknown): unknown {
  return mergeByScope(scopeOf(row), key, incoming, stored);
}

export function mergeByScope(scope: Scope, key: string, incoming: unknown, stored: unknown): unknown {
  if (!SCOPED_KEYS.has(key) || !Array.isArray(incoming)) return incoming;
  if (scope.all) return incoming;
  const ctx = context(scope);
  const old = Array.isArray(stored) ? (stored as Row[]) : [];
  const oldById = new Map(old.map((r) => [idOf(key, r), r]));
  const hidden = old.filter((r) => r && !visibleRow(key, r, scope, ctx));
  const hiddenIds = new Set(hidden.map((r) => idOf(key, r)));
  const out = (incoming as Row[])
    .filter((r) => r && !hiddenIds.has(idOf(key, r)))
    .map((r) => {
      const before = oldById.get(idOf(key, r));
      if (!before || !Array.isArray(before.routerIps) || !Array.isArray(r.routerIps)) return r;
      const outside = (before.routerIps as unknown[]).filter((ip) => !scope.routers.has(String(ip)));
      const inside = (r.routerIps as unknown[]).filter((ip) => scope.routers.has(String(ip)));
      return { ...r, routerIps: [...new Set([...inside, ...outside])] };
    });
  return [...out, ...hidden];
}

export function staffMayUseRouter(row: StaffRow, ip: string) {
  const scope = scopeOf(row);
  return scope.all || scope.routers.has(ip);
}

// ---- what they may do -------------------------------------------------------

/** Saved settings only the owner (or an Administrator) changes. */
const OWNER_KEYS = new Set([
  "systemUsers", "subscription", "paymentSettings", "commissionSettings", "smsSettings", "whatsappSettings", "domainSettings",
  "branding", "region", "notificationSettings", "hotspotPolicySettings", "communityLinks", "winbackSettings", "revenueSettings", "senderNames", "paymentAccounts", "agentPermissionDefaults", "agentSettingsDefaults", "agentSummaries", "agentSummarySent", "agentActivity",
]);
/** Router and site set-up. */
const NETWORK_KEYS = new Set([
  "routers", "businessLocations", "accessPoints", "masterPortal", "captivePortalConfigs", "routerConfigs", "hotspotSettings",
  "routerSettings", "routerCleanup", "userConnectionState", "routerAlertState",
]);
/** Selling: packages, vouchers and agents. */
const SALES_KEYS = new Set([
  "packages", "deletedPackages", "packageTemplates", "vouchers", "voucherBatches", "voucherPresets", "voucherTrash", "agents", "agentCollections",
  "agentPayments", "approvalRequests",
]);
/** Everyday router care Customer Support may still do (no set-up, no typed commands). */
const SUPPORT_ACTIONS = new Set(["kick-user", "block-user", "unblock-user", "sync-vouchers"]);
const SELLING_ACTIONS = new Set(["sync-packages", "sync-vouchers", "sync-files", "push-to-router", "sync-time"]);

const NO = (role: StaffRole) => `Your role (${STAFF_ROLE_NAMES[role]}) cannot do this. Ask the business owner.`;

function canWriteKey(role: StaffRole, key: string): boolean {
  if (role === "administrator") return key !== "subscription";
  if (OWNER_KEYS.has(key)) return false;
  // Manager, and a Client (who owns the WiFi business at their sites): everything for their sites.
  if (role === "manager" || role === "client") return true;
  // Router status and connection lists update as routers check in, so every role saves them (the
  // router's own settings are kept as stored for roles without set-up rights, see access.ts).
  if (key === "routers" || key === "userConnectionState" || key === "routerAlertState") return true;
  if (NETWORK_KEYS.has(key)) return role === "technician";
  if (SALES_KEYS.has(key)) return role === "financial" || (role === "customer-support" && key === "vouchers");
  return true; // activity log, alerts and other shared lists
}

export function staffCanRead(row: StaffRow, key: string): boolean {
  const role = staffRoleOf(row);
  if (key === "systemUsers") return role === "administrator";
  if (key === "paymentSettings" || key === "subscription") return role === "administrator";
  return true;
}

/** Roles that set up routers and sites. */
export function staffConfigures(row: StaffRow) {
  const role = staffRoleOf(row);
  return role === "administrator" || role === "manager" || role === "client" || role === "technician";
}

export function staffCanWrite(row: StaffRow, key: string): boolean {
  return canWriteKey(staffRoleOf(row), key);
}

/** Why a system user cannot make this request, or null. Saved lists are checked in access.ts. */
export function staffBlock(row: StaffRow, method: string, pathname: string, body?: unknown): string | null {
  const role = staffRoleOf(row);
  const reading = method === "GET" || method === "HEAD";
  // Never: the owner's own password and account, the platform area, Client Sites, wiping data.
  if (/^\/api\/(super|installer|access)(\/|$)/.test(pathname)) return NO(role);
  if (/^\/api\/auth\/(password|register|setup)(\/|$)/.test(pathname)) return "Only the business owner can change the account password.";
  if (/^\/api\/business\/(installer-support|profile)(\/|$)/.test(pathname) && !reading && role !== "administrator") return NO(role);
  if (pathname === "/api/state" && method === "DELETE") return NO(role);
  if (pathname.startsWith("/api/events") && role !== "administrator") return NO(role);
  const money = /^\/api\/(payments|reports)(\/|$)/.test(pathname);
  if (money && (role === "technician" || role === "customer-support")) return NO(role);
  if (method === "POST" && (pathname === "/api/provision" || pathname === "/api/routers/winbox-arm")) {
    if (!(role === "administrator" || role === "manager" || role === "client" || role === "technician")) return NO(role);
  }
  // Router actions: only on their routers, and only what their role does.
  if (/^\/api\/routers\//.test(pathname)) {
    const b = (body && typeof body === "object" ? body : {}) as { ip?: unknown; action?: unknown };
    const ip = reading ? "" : String(b.ip ?? "");
    if (ip && !staffMayUseRouter(row, ip)) return "This router is not one of yours.";
    if (pathname === "/api/routers/jobs" && method === "POST") {
      const action = typeof b.action === "string" ? b.action : "";
      const allowed =
        role === "administrator" || role === "manager" || role === "client" || role === "technician"
          ? true
          : role === "financial"
              ? SELLING_ACTIONS.has(action)
              : SUPPORT_ACTIONS.has(action);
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
