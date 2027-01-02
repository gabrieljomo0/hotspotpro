// Installer accounts: the businesses they build for clients, handing them over, and asking for help access.

import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { rawSessionFromRequest, VIEW_COOKIE, sessionCookie, type Session } from "./auth";
import { activeSupport, INSTALLER_ROLES, installerOf, mayInstall, waitingCode } from "./installerAccess";
import { sendSms, smsReady } from "./sms";
import { getTenant, listAccounts, listTenants, withTenant, type TenantRecord } from "./store";

/** The signed-in installer account, or a ready "not allowed" answer. */
export function requireInstaller(request: Request): Session | NextResponse {
  const session = rawSessionFromRequest(request);
  // A business owner (their own session, not an agent's) or an older installer-only account.
  if (!session || session.st || !((session.role === "installer" && session.ins) || session.role === "admin")) {
    return NextResponse.json({ message: "Sign in to your account first." }, { status: 401 });
  }
  const account = listAccounts().find((a) => a.id === session.sub && INSTALLER_ROLES.has(a.role));
  if (!account) return NextResponse.json({ message: "This account no longer exists." }, { status: 401 });
  return session;
}

/** The same, and approved: anything that works on client businesses. */
export function requireApproved(request: Request): Session | NextResponse {
  const session = requireInstaller(request);
  if (session instanceof Response || mayInstall(session.sub)) return session;
  return NextResponse.json({ message: "This is for approved installers. Ask for access first: it opens when you are approved.", apply: true }, { status: 403 });
}

export function isResponse(value: unknown): value is NextResponse {
  return value instanceof Response;
}

/** A client business this installer built, or null. One whose client ended it is still in their list. */
export function ownClient(session: Session, tenantId: string): TenantRecord | null {
  const tenant = getTenant(tenantId);
  return tenant && tenant.installerId === session.sub && tenant.installerLeft !== "installer" ? tenant : null;
}

export function clientSummary(tenant: TenantRecord, now = Date.now()) {
  const owner = listAccounts().find((a) => a.id === tenant.ownerAccountId);
  const support = tenant.handover === "done" ? activeSupport(tenant, now) : null;
  return {
    id: tenant.id,
    /** What the client reads out to HotspotPro. */
    clientId: tenant.tag.toUpperCase(),
    businessName: tenant.name,
    clientName: owner?.name ?? "",
    clientPhone: owner?.phone ?? "",
    clientEmail: owner?.email ?? "",
    createdAt: tenant.createdAt,
    status: tenant.status,
    handover: tenant.handover ?? "done",
    handedOverAt: tenant.handedOverAt ?? null,
    clientSignedIn: !!owner && !owner.passwordPending,
    support: support ? { mode: support.mode, untilMs: support.untilMs } : null,
    /** Asked, and the client has not answered yet: until when their code works. */
    codeUntil: waitingCode(tenant, now)?.untilMs ?? null,
    off: tenant.clientOff ?? [],
    /** Who ended the connection, if it ended. */
    ended: installerOf(tenant) ? null : tenant.installerLeft ?? null,
  };
}

export function clientsOf(installerId: string) {
  return listTenants()
    .filter((t) => t.installerId === installerId && t.installerLeft !== "installer")
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .map((t) => clientSummary(t));
}

/** Where people open the website (links in texts point here). */
export function siteUrl(request: Request) {
  const configured = (process.env.HOTSPOTPRO_SITE_URL || process.env.HOTSPOTPRO_PORTAL_URL || "").replace(/\/+$/, "");
  if (configured) return configured.replace(/\/portal.*$/, "");
  return (request.headers.get("origin") || "http://localhost:3000").replace(/\/+$/, "");
}

/** A text through the platform owner's SMS gateway (a new client business has none of its own yet). */
export async function platformSms(phone: string, text: string): Promise<boolean> {
  if (phone.replace(/[^0-9]/g, "").length < 9) return false;
  const superAccount = listAccounts().find((a) => a.role === "superadmin");
  if (!superAccount) return false;
  const result = await withTenant(superAccount.tenantId, () => sendSms(phone, text)).catch(() => ({ ok: false }));
  return result.ok;
}

/** The super admin's own SMS account is connected, so platform texts can go out. */
export function platformSmsReady(): boolean {
  const me = listAccounts().find((a) => a.role === "superadmin");
  return !!me && withTenant(me.tenantId, smsReady);
}

export function newSetupToken() {
  return crypto.randomBytes(24).toString("hex");
}

/** Where an installer goes back to: "My clients" in their own dashboard (or the older installer portal). */
export function installerHome(session: Session) {
  return session.ins ? `/installer-portal/${encodeURIComponent(session.sub)}` : "/dashboards";
}

/** Cookie that puts an installer inside one client's business (cleared with maxAge 0). */
export function viewCookie(tenantId: string, maxAge?: number) {
  return { ...sessionCookie(tenantId, maxAge), name: VIEW_COOKIE };
}
