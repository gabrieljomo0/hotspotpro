// When may an installer open a client's business, and how much may they do there?
//
//  - While they are still building it (handover "setup"): everything, like the owner.
//  - After handing it over: whatever Support access the owner has open. Handover opens it as
//    "edit" with no end, so the builder can keep working; otherwise nothing, unless the owner opened it
//    ("view" = look only, "edit" = make changes), until the time the owner chose or until
//    the owner turns it off. The server checks this on every request.
//  - Never, whatever the access: the owner's password and account, online-access payments,
//    payment and staff settings, wiping data, or the help-access switch itself (see adapter.ts).

import { getTenant, listAccounts, type TenantRecord } from "./store";

export type InstallerMode = "edit" | "view";

/** Who can set up businesses for clients: every business owner (and older installer-only accounts). */
export const INSTALLER_ROLES = new Set<string>(["admin", "superadmin", "installer"]);

/** Help access the owner gave, if it is still open right now. */
export function activeSupport(tenant: TenantRecord, now = Date.now()) {
  const s = tenant.support;
  if (!s) return null;
  if (s.untilMs !== null && s.untilMs <= now) return null;
  return s;
}

export function installerMode(installerAccountId: string, tenantId: string, now = Date.now()): InstallerMode | null {
  const tenant = getTenant(tenantId);
  if (!tenant || tenant.installerId !== installerAccountId) return null;
  const account = listAccounts().find((a) => a.id === installerAccountId);
  if (!account || !INSTALLER_ROLES.has(account.role)) return null;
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
const CONFIG_MESSAGE = "Configuration is done by the person who set up your business. Turn on Support access in Settings so they can do it.";

export function clientBlock(method: string, pathname: string, body?: unknown): string | null {
  if (/^\/api\/installer(\/|$)/.test(pathname)) return "Client Sites is not part of a business that was set up for you.";
  if (method === "POST" && (pathname === "/api/provision" || pathname === "/api/routers/winbox-arm")) return CONFIG_MESSAGE;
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

/** Saved slices an installer may never change. */
const NEVER_KEYS = new Set(["paymentSettings", "systemUsers", "subscription"]);

/** Why this request is refused for an installer working inside a client's business, or null if it is fine. */
export function installerBlock(mode: InstallerMode, method: string, pathname: string): string | null {
  if (/^\/api\/(auth\/me|auth\/logout|installer)(\/|$)/.test(pathname)) return null;
  if (NEVER.some((re) => re.test(pathname))) return "Installers cannot use this part of a client's account.";
  const reading = method === "GET" || method === "HEAD";
  if (reading) return null;
  if (mode === "view") return "View-only help access: the owner has not allowed changes.";
  if (pathname === "/api/state" && method === "DELETE") return "Installers cannot wipe a client's data.";
  const key = pathname.match(/^\/api\/state\/([^/]+)$/)?.[1];
  if (key && NEVER_KEYS.has(decodeURIComponent(key))) return "Only the owner can change this setting.";
  if (/^\/api\/access(\/|$)/.test(pathname)) return "Only the owner pays for online access.";
  return null;
}
