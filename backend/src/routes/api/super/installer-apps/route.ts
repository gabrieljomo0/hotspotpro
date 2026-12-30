import { NextResponse } from "next/server";
import { isDenied, requireSuper } from "@/server/superGuard";
import { addAudit, listAccounts } from "@/server/store";
import { welcomeAccount } from "@/server/groupInvites";
import { decideInstallerApp, listInstallerApps } from "@/server/certifiedInstallers";

// Super admin → Installers. GET: every application. POST { action: "approve" | "reject" | "remove", id }.
export async function GET(request: Request) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  return NextResponse.json({ applications: listInstallerApps().map((a) => ({ ...a, tenantId: listAccounts().find((x) => x.id === a.accountId)?.tenantId ?? null })) });
}

export async function POST(request: Request) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  const body = (await request.json().catch(() => ({}))) as { action?: string; id?: string };
  const action = body.action;
  if ((action === "approve" || action === "reject" || action === "remove") && typeof body.id === "string") {
    if (!decideInstallerApp(body.id, action)) return NextResponse.json({ message: "Not found." }, { status: 404 });
    const app = action === "approve" ? listInstallerApps().find((a) => a.id === body.id) : null;
    if (app) void welcomeAccount("installer", { phone: app.phone, email: app.email ?? "", name: app.name, business: app.business ?? "" }).catch(() => undefined);
    addAudit({ type: "site", text: `Certified installer application: ${action}`, actor: guard.email });
    return NextResponse.json({ ok: true });
  }
  return NextResponse.json({ message: "Unknown action." }, { status: 400 });
}
