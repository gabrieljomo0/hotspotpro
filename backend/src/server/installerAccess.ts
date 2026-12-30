// When may an installer open a client's business, and how much may they do there?
//
//  - While they are still building it (handover "setup"): everything, like the owner.
//  - After handing it over: nothing, until the owner lets them in. The installer asks, the owner gets a
//    one-time code to pass on or a Confirm button, and that opens it for HELP_HOURS. The owner can also open
//    it themselves in Settings ("view" = look only, "edit" = make changes) and close it at any time. The
//    super admin can give it back to the installer too. The server checks this on every request.
//  - Only installers the super admin approved (Super admin -> Installers) build for clients at all.
//  - Never, whatever the access: the owner's sign-in details, where their money goes (payment accounts,
//    payouts, wallets), staff, wiping data, or the help-access switch itself (see adapter.ts).

import { AGENT_KEYS, PACKAGE_KEYS, VOUCHER_KEYS } from "./staff";
import { randomInt } from "node:crypto";
import { getTenant, listAccounts, platformSettings, updateTenant, type TenantRecord } from "./store";

export type InstallerMode = "edit" | "view";

/** The kinds of account that can be an installer. Which of them are: mayInstall. */
export const INSTALLER_ROLES = new Set<string>(["admin", "superadmin", "installer"]);

/** May this account build businesses for clients? The super admin, and people whose application was approved. */
export function mayInstall(accountId: string): boolean {
  const account = listAccounts().find((a) => a.id === accountId);
  if (!account) return false;
  if (account.role === "superadmin" || account.role === "installer") return true;
  if (isHandedOverClient(getTenant(account.tenantId))) return false; // somebody's client, not an installer
  return (platformSettings().installerApps ?? []).some((a) => a.accountId === accountId && a.status === "approved");
}

/** How long a confirmed request keeps the business open for the installer, and how long its code works. */
export const HELP_HOURS = 24;
const CODE_TRIES = 5;

/** The request that is waiting for the owner's answer, if any. */
export const waitingCode = (tenant: TenantRecord, now = Date.now()) => (tenant.supportCode && tenant.supportCode.untilMs > now ? tenant.supportCode : null);
export function newSupportCode(tenantId: string): string {
  const code = String(randomInt(100000, 1000000));
  updateTenant(tenantId, { supportCode: { code, untilMs: Date.now() + HELP_HOURS * 3600000, tries: 0 }, supportRequestedAt: new Date().toISOString() });
  return code;
}
/** The owner said yes: open for the installer until it runs out or the owner closes it. */
export function openForInstaller(tenantId: string) {
  updateTenant(tenantId, { support: { mode: "edit", untilMs: Date.now() + HELP_HOURS * 3600000, grantedAt: new Date().toISOString() }, supportCode: undefined, supportRequestedAt: undefined });
}
/** The installer typed the code. Null when it was right (it is open now), else why not. */
export function tryCode(tenant: TenantRecord, typed: string): string | null {
  const wait = waitingCode(tenant);
  if (!wait) return "There is no request waiting. Ask the client again.";
  if (typed.replace(/\D/g, "") === wait.code) {
    openForInstaller(tenant.id);
    return null;
  }
  const tries = wait.tries + 1;
  updateTenant(tenant.id, { supportCode: tries >= CODE_TRIES ? undefined : { ...wait, tries } });
  return tries >= CODE_TRIES ? "Wrong code too many times. Ask the client again to get a new one." : "That is not the code. Check it with the client.";
}

/** Who may still work with this business as its installer. Nobody, once either side ended it. */
export const installerOf = (tenant: TenantRecord | null | undefined) => (tenant?.installerLeft ? undefined : tenant?.installerId);
export function endConnection(tenantId: string, by: "installer" | "client") {
  updateTenant(tenantId, { installerLeft: by, support: null, supportCode: undefined, supportRequestedAt: undefined });
}

/** Help access the owner gave, if it is still open right now. */
export function activeSupport(tenant: TenantRecord, now = Date.now()) {
  const s = tenant.support;
  if (!s) return null;
  // Handing over used to leave it open by itself: the owner never agreed to that one.
  if (s.grantedAt === tenant.handedOverAt) return null;
  if (s.untilMs !== null && s.untilMs <= now) return null;
  return s;
}

export function installerMode(installerAccountId: string, tenantId: string, now = Date.now()): InstallerMode | null {
  const tenant = getTenant(tenantId);
  if (!tenant || installerOf(tenant) !== installerAccountId) return null;
  const account = listAccounts().find((a) => a.id === installerAccountId);
  if (!account || !INSTALLER_ROLES.has(account.role) || !mayInstall(installerAccountId)) return null;
  if (tenant.handover === "setup") return "edit";
  return activeSupport(tenant, now)?.mode ?? null;
}

/** Always off-limits to an installer inside a client's business. */
const NEVER = [
  /^\/api\/auth\/(password|register|setup)(\/|$)/,
  /^\/api\/business\/installer-support(\/|$)/,
  /^\/api\/super(\/|$)/,
];
/**
 * A business that was built for its owner and handed over: the owner runs everything (agents
 * included) except Client Sites and router setup, which the person who built it does for them
 * through Support access. The router list itself still updates as routers check in.
 */
export function isHandedOverClient(tenant: TenantRecord | null | undefined) {
  return !!tenant?.installerId && tenant.handover === "done";
}

/** Router jobs the owner of a handed-over business may still send: everyday care, no configuration. */
const CLIENT_ROUTER_ACTIONS = new Set([
  "reboot", "kick-user", "block-user", "unblock-user", // look after the router and connected users
  "sync-packages", "sync-vouchers", "sync-files", "push-to-router", "sync-time", // automatic when selling
]);
/** Saved configuration the owner of a handed-over business cannot change (the person who set it up does). */
const CLIENT_LOCKED_KEYS = new Set([
  "businessLocations", "accessPoints", "ipBindings", "masterPortal", "captivePortalConfigs", "routerConfigs", "hotspotSettings", "routerSettings",
]);
/** Adding or setting up routers, and changing the map or the sites. */
const CLIENT_NEVER = /^\/api\/(provision(\/address)?|routers\/(winbox-arm|map|device-page)|sites\/delete)$/;
const CONFIG_MESSAGE = "Configuration is done by the person who set up your business. They can do it when you let them in (Settings, Support access), or contact HotspotPro under Help & Support.";

/** What the installer may give or keep back. Configuration is not here: it is never the client's. Payments, support
 *  access and the subscription are not here either: those always stay with the owner. */
export const CLIENT_PERM_NAMES = {
  vouchers: "Vouchers", packages: "Packages and prices", customers: "Active users", agents: "Agents", money: "Revenue and reports", network: "Routers, map and passwords",
} as const;
export type ClientPerm = keyof typeof CLIENT_PERM_NAMES;
const CLIENT_PERMS = Object.keys(CLIENT_PERM_NAMES) as ClientPerm[];
/** The parts to keep back, tidied. Null when it is not a list, or nothing would be left. */
export function cleanClientOff(v: unknown): ClientPerm[] | null {
  if (!Array.isArray(v)) return null;
  const off = CLIENT_PERMS.filter((p) => v.includes(p));
  return off.length < CLIENT_PERMS.length ? off : null;
}
/** What the owner of this business (and the people they add) cannot use. Nothing, unless it was set up for them. */
export const clientOffOf = (tenant: TenantRecord | null | undefined): ClientPerm[] => (isHandedOverClient(tenant) ? tenant?.clientOff ?? [] : []);

/** A saved list that belongs to a part the installer kept back, or to Configuration. */
export function clientKeyLocked(tenant: TenantRecord | null | undefined, key: string): boolean {
  if (!isHandedOverClient(tenant)) return false;
  const off = clientOffOf(tenant);
  return CLIENT_LOCKED_KEYS.has(key)
    || (off.includes("vouchers") && VOUCHER_KEYS.has(key)) || (off.includes("packages") && PACKAGE_KEYS.has(key)) || (off.includes("agents") && AGENT_KEYS.has(key));
}
const OFF_MESSAGE = "This part is looked after by the person who set up your business. Ask them if you need it.";
const JOB_PERM: Record<string, ClientPerm> = { reboot: "network", "kick-user": "customers", "block-user": "customers", "unblock-user": "customers" };

function offBlock(method: string, pathname: string, body: unknown, off: ClientPerm[]): boolean {
  if (!off.length) return false;
  const reading = method === "GET" || method === "HEAD";
  if (off.includes("money") && /^\/api\/(payments|reports)(\/|$)/.test(pathname) && !/^\/api\/payments\/(info|paystack-check)(\/|$)/.test(pathname)) return true;
  if (off.includes("network") && pathname === "/api/routers/map") return true;
  if (reading) return false;
  if (off.includes("vouchers") && /^\/api\/vouchers(\/|$)/.test(pathname)) return true;
  if (off.includes("customers") && /^\/api\/customers(\/|$)/.test(pathname)) return true;
  if (off.includes("agents") && /^\/api\/(agents|payouts)(\/|$)/.test(pathname)) return true;
  const job = pathname === "/api/routers/jobs" ? JOB_PERM[String((body as { action?: unknown } | undefined)?.action)] : undefined;
  return !!job && off.includes(job);
}

export function clientBlock(method: string, pathname: string, body?: unknown, off: ClientPerm[] = []): string | null {
  if (offBlock(method, pathname, body, off)) return OFF_MESSAGE;
  if (/^\/api\/installer(\/|$)/.test(pathname)) return "Client Sites is not part of a business that was set up for you.";
  if (/^\/api\/installers\/apply(\/|$)/.test(pathname)) return "This business was set up for you by an installer, so it cannot apply as one.";
  if (/^\/api\/routers\/ruijie-setup(\/|$)/.test(pathname)) return CONFIG_MESSAGE;
  if (method !== "GET" && method !== "HEAD" && CLIENT_NEVER.test(pathname)) return CONFIG_MESSAGE;
  const key = method === "PUT" ? pathname.match(/^\/api\/state\/([^/]+)$/)?.[1] : undefined;
  if (key && CLIENT_LOCKED_KEYS.has(decodeURIComponent(key))) return CONFIG_MESSAGE;
  if (method === "POST" && pathname === "/api/routers/jobs") {
    const action = body && typeof body === "object" ? (body as { action?: unknown }).action : undefined;
    // No typed RouterOS commands (the console) and no settings changes: only the everyday actions above.
    if (typeof action !== "string" || !CLIENT_ROUTER_ACTIONS.has(action)) {
      return typeof action === "string" ? CONFIG_MESSAGE : "Running commands on the router is not available in this account.";
    }
  }
  return null;
}

/** Where the client's money goes, and who may sign in: never the installer's to change, also while building. */
const NEVER_KEYS = new Set(["paymentSettings", "paymentAccounts", "commissionSettings", "agentPayoutSchedule", "agentPayouts", "systemUsers", "rolePermissions", "subscription"]);
const MONEY_PATHS = /^\/api\/(payouts|agents\/wallet|billing\/method|payments\/paystack-check|business\/referrals)(\/|$)/;
/** Still on the default password, which the installer knows: these wait until the owner chooses their own. */
export const DEFAULT_LOGIN_MESSAGE = "Choose your own password first (at the top of the page). The person who set up your business still knows this one.";
/** Nothing is sold with it either: no vouchers, and no agents to sell them. */
export const defaultLoginLocked = (key: string) => NEVER_KEYS.has(key) || VOUCHER_KEYS.has(key) || AGENT_KEYS.has(key);
export function defaultLoginBlock(method: string, pathname: string): string | null {
  if (method === "GET" || method === "HEAD") return null;
  const key = pathname.match(/^\/api\/state\/([^/]+)$/)?.[1];
  return (key && defaultLoginLocked(decodeURIComponent(key))) || MONEY_PATHS.test(pathname) || /^\/api\/(auth\/emails|vouchers\/action|agents)(\/|$)/.test(pathname) ? DEFAULT_LOGIN_MESSAGE : null;
}
type Inside = { via?: string; sup?: boolean };
/** An installer (not the super admin) working in a client's business. */
const installerInside = (s: Inside) => s.via === "installer" && !s.sup;
export const installerKeyLocked = (s: Inside, key: string) => installerInside(s) && NEVER_KEYS.has(key);
/** The client's payment keys are not even shown to them. */
export const installerKeyHidden = (s: Inside, key: string) => installerInside(s) && (key === "paymentSettings" || key === "paymentAccounts");

/** Why this request is refused for an installer working inside a client's business, or null if it is fine. */
export function installerBlock(mode: InstallerMode, method: string, pathname: string, sup = false): string | null {
  if (/^\/api\/(auth\/me|auth\/logout|installer)(\/|$)/.test(pathname)) return null;
  if (NEVER.some((re) => re.test(pathname))) return "Installers cannot use this part of a client's account.";
  const reading = method === "GET" || method === "HEAD";
  if (reading) return null;
  if (mode === "view") return "View-only help access: the owner has not allowed changes.";
  if (pathname === "/api/state" && method === "DELETE") return "Installers cannot wipe a client's data.";
  const key = pathname.match(/^\/api\/state\/([^/]+)$/)?.[1];
  if (sup) return null;
  if (key && NEVER_KEYS.has(decodeURIComponent(key))) return "Only the owner can change this setting.";
  if (MONEY_PATHS.test(pathname)) return "Only the owner can do this: it is about their money.";
  if (/^\/api\/access(\/|$)/.test(pathname)) return "Only the owner pays for online access.";
  return null;
}
