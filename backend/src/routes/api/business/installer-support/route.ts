import { NextResponse } from "next/server";
import { sessionFromRequest } from "@/server/auth";
import { activeSupport } from "@/server/installerAccess";
import { addAudit, getTenant, listAccounts, updateTenant } from "@/server/store";

// The owner's switch for their installer's help access. (Installers can never reach this route; see installerAccess.ts.)

function owner(request: Request) {
  const session = sessionFromRequest(request);
  if (!session || session.role !== "admin" || session.via || !session.tid) return null;
  const tenant = getTenant(session.tid);
  return tenant ? { session, tenant } : null;
}

function view(tenantId: string) {
  const tenant = getTenant(tenantId)!;
  const installer = tenant.installerId ? listAccounts().find((a) => a.id === tenant.installerId && a.role === "installer") : undefined;
  const support = activeSupport(tenant);
  return {
    installer: installer ? { name: installer.name ?? "", phone: installer.phone ?? "", email: installer.email ?? "" } : null,
    support: support ? { mode: support.mode, untilMs: support.untilMs, grantedAt: support.grantedAt } : null,
    requestedAt: tenant.supportRequestedAt ?? null,
  };
}

export async function GET(request: Request) {
  const who = owner(request);
  if (!who) return NextResponse.json({ message: "Owner only." }, { status: 401 });
  return NextResponse.json(view(who.tenant.id), { headers: { "Cache-Control": "no-store" } });
}

//   PUT { mode: "view" | "edit", hours: 1 | 24 | null }   or   { off: true }
export async function PUT(request: Request) {
  const who = owner(request);
  if (!who) return NextResponse.json({ message: "Owner only." }, { status: 401 });
  if (!who.tenant.installerId) return NextResponse.json({ message: "No installer is linked to this business." }, { status: 409 });
  const body = (await request.json().catch(() => ({}))) as { mode?: string; hours?: number | null; off?: boolean };
  if (body.off) {
    updateTenant(who.tenant.id, { support: null, supportRequestedAt: undefined });
    addAudit({ type: "installer-support-off", text: `${who.session.email} closed installer help access`, tenantId: who.tenant.id, actor: who.session.email });
    return NextResponse.json(view(who.tenant.id));
  }
  const mode = body.mode === "edit" ? "edit" : body.mode === "view" ? "view" : null;
  if (!mode) return NextResponse.json({ message: "Choose View only or Can make changes." }, { status: 400 });
  const hours = body.hours === null ? null : Number(body.hours);
  if (hours !== null && ![1, 24].includes(hours)) return NextResponse.json({ message: "Choose 1 hour, 24 hours or until you turn it off." }, { status: 400 });
  updateTenant(who.tenant.id, {
    support: { mode, untilMs: hours === null ? null : Date.now() + hours * 3600000, grantedAt: new Date().toISOString() },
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
