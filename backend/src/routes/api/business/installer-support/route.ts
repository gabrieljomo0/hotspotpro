import { NextResponse } from "next/server";
import { sessionFromRequest } from "@/server/auth";
import { onDefaultLogin } from "@/server/defaultLogin";
import { activeSupport, DEFAULT_LOGIN_MESSAGE, endConnection, HELP_HOURS, installerOf, openForInstaller, waitingCode } from "@/server/installerAccess";
import { addAudit, getTenant, listAccounts, updateTenant } from "@/server/store";

// The owner's switch for their installer's help access. (Installers can never reach this route; see installerAccess.ts.)

function owner(request: Request) {
  const session = sessionFromRequest(request);
  if (!session || session.role !== "admin" || session.st || session.via || !session.tid) return null;
  const tenant = getTenant(session.tid);
  return tenant ? { session, tenant } : null;
}

function view(tenantId: string) {
  const tenant = getTenant(tenantId)!;
  const by = installerOf(tenant), installer = by ? listAccounts().find((a) => a.id === by) : undefined;
  const support = activeSupport(tenant), wait = waitingCode(tenant);
  return {
    installer: installer ? { name: installer.name ?? "", phone: installer.phone ?? "", email: installer.email ?? "" } : null,
    support: support ? { mode: support.mode, untilMs: support.untilMs, grantedAt: support.grantedAt } : null,
    requestedAt: wait ? tenant.supportRequestedAt ?? null : null,
    /** For the owner only: the code to pass on. */
    request: wait ? { code: wait.code, untilMs: wait.untilMs } : null,
    hours: HELP_HOURS,
  };
}

export async function GET(request: Request) {
  const who = owner(request);
  if (!who) return NextResponse.json({ message: "Owner only." }, { status: 401 });
  return NextResponse.json(view(who.tenant.id), { headers: { "Cache-Control": "no-store" } });
}

//   PUT { mode: "view" | "edit", hours: 1 | 24 | null }   or   { off: true }   or   { end: true } (their installer can no longer ask either)
export async function PUT(request: Request) {
  const who = owner(request);
  if (!who) return NextResponse.json({ message: "Owner only." }, { status: 401 });
  if (!installerOf(who.tenant)) return NextResponse.json({ message: "No installer is linked to this business." }, { status: 409 });
  const body = (await request.json().catch(() => ({}))) as { mode?: string; hours?: number | null; off?: boolean; confirm?: boolean; decline?: boolean; end?: boolean };
  if (body.end) {
    // Whoever knows the default password could be the installer.
    if (onDefaultLogin(who.session)) return NextResponse.json({ message: DEFAULT_LOGIN_MESSAGE }, { status: 403 });
    endConnection(who.tenant.id, "client");
    addAudit({ type: "installer-left", text: `${who.session.email} ended the connection with their installer`, tenantId: who.tenant.id, actor: who.session.email });
    return NextResponse.json(view(who.tenant.id));
  }
  if (body.confirm || body.decline) {
    // The answer to the installer's request.
    if (!waitingCode(who.tenant)) return NextResponse.json({ message: "That request has run out. They can ask again." }, { status: 409 });
    if (body.confirm) openForInstaller(who.tenant.id);
    else updateTenant(who.tenant.id, { supportCode: undefined });
    addAudit({
      type: body.confirm ? "installer-support-on" : "installer-support-declined",
      text: body.confirm ? `${who.session.email} confirmed the installer's request (can make changes, ${HELP_HOURS} hours)` : `${who.session.email} said no to the installer's request`,
      tenantId: who.tenant.id,
      actor: who.session.email,
    });
    return NextResponse.json(view(who.tenant.id));
  }
  if (body.off) {
    updateTenant(who.tenant.id, { support: null, supportCode: undefined, supportRequestedAt: undefined });
    addAudit({ type: "installer-support-off", text: `${who.session.email} closed installer help access`, tenantId: who.tenant.id, actor: who.session.email });
    return NextResponse.json(view(who.tenant.id));
  }
  const mode = body.mode === "edit" ? "edit" : body.mode === "view" ? "view" : null;
  if (!mode) return NextResponse.json({ message: "Choose View only or Can make changes." }, { status: 400 });
  const hours = body.hours === null ? null : Number(body.hours);
  if (hours !== null && ![1, 24].includes(hours)) return NextResponse.json({ message: "Choose 1 hour, 24 hours or until you turn it off." }, { status: 400 });
  updateTenant(who.tenant.id, {
    support: { mode, untilMs: hours === null ? null : Date.now() + hours * 3600000, grantedAt: new Date().toISOString() },
    supportCode: undefined,
    supportRequestedAt: undefined,
  });
  addAudit({
    type: "installer-support-on",
    text: `${who.session.email} opened installer help access (${mode === "view" ? "view only" : "can make changes"}, ${hours === null ? "until turned off" : `${hours} hour${hours === 1 ? "" : "s"}`})`,
    tenantId: who.tenant.id,
    actor: who.session.email,
  });
  return NextResponse.json(view(who.tenant.id));
}
