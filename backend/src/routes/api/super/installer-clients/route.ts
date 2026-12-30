import { NextResponse } from "next/server";
import { mayInstall } from "@/server/installerAccess";
import { clientSummary } from "@/server/installers";
import { isDenied, requireSuper } from "@/server/superGuard";
import { addAudit, getTenant, listAccounts, listTenants, updateTenant } from "@/server/store";

// Super admin → Installers → Client businesses: every business an installer built for somebody.
//   GET -> { clients, installers }   installers: who a business can be given to
//   POST { id, action: "give", installerId? } -> the installer may work on it again, without the owner's code
//   POST { id, action: "payments", on }       -> the client may set up their own MoMo / payment gateway, or not (on at first)
//   POST { id, action: "close" }              -> the installer is out again
function installers() {
  return listAccounts().filter((a) => mayInstall(a.id)).map((a) => ({ id: a.id, name: a.name || a.email, business: a.businessName ?? "" }));
}
function row(id: string) {
  const tenant = getTenant(id)!;
  const by = listAccounts().find((a) => a.id === tenant.installerId);
  return { ...clientSummary(tenant), ownPayments: tenant.payOff !== true, installer: { id: tenant.installerId ?? "", name: by?.name || by?.email || "Deleted account", phone: by?.phone ?? "", tenantId: by?.tenantId ?? "", approved: !!by && mayInstall(by.id) } };
}

export async function GET(request: Request) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  const clients = listTenants().filter((t) => t.installerId).sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)).map((t) => row(t.id));
  return NextResponse.json({ clients, installers: installers() }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  const body = (await request.json().catch(() => ({}))) as { id?: unknown; action?: unknown; installerId?: unknown; on?: unknown };
  const tenant = getTenant(String(body.id ?? ""));
  if (!tenant?.installerId) return NextResponse.json({ message: "No installer built this business." }, { status: 404 });
  if (body.action === "give") {
    const to = installers().find((i) => i.id === (typeof body.installerId === "string" && body.installerId ? body.installerId : tenant.installerId));
    if (!to) return NextResponse.json({ message: "That person is not an approved installer. Approve them first, or choose somebody else." }, { status: 400 });
    if (tenant.ownerAccountId === to.id) return NextResponse.json({ message: "That is the owner of this business." }, { status: 400 });
    updateTenant(tenant.id, {
      installerId: to.id,
      installerLeft: undefined,
      ...(tenant.handover === "setup" ? {} : { support: { mode: "edit" as const, untilMs: null, grantedAt: new Date().toISOString() } }),
      supportCode: undefined,
      supportRequestedAt: undefined,
    });
    addAudit({ type: "installer-given-back", text: `${guard.email} gave "${tenant.name}" to installer ${to.name} to work on`, tenantId: tenant.id, actor: guard.email });
  } else if (body.action === "close") {
    updateTenant(tenant.id, { support: null, supportCode: undefined });
    addAudit({ type: "installer-support-off", text: `${guard.email} closed the installer's access to "${tenant.name}"`, tenantId: tenant.id, actor: guard.email });
  } else if (body.action === "payments" && typeof body.on === "boolean") {
    updateTenant(tenant.id, { payOff: body.on ? undefined : true });
    addAudit({ type: "client-payments", text: `${guard.email} switched ${body.on ? "on" : "off"} own payment set-up for "${tenant.name}"`, tenantId: tenant.id, actor: guard.email });
  } else return NextResponse.json({ message: "Unknown action." }, { status: 400 });
  return NextResponse.json({ client: row(tenant.id) });
}
