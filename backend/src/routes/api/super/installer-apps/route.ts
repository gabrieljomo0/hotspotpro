import { NextResponse } from "next/server";
import { isDenied, requireSuper } from "@/server/superGuard";
import { addAudit, listAccounts, withTenant } from "@/server/store";
import { welcomeAccount, welcomeSettings } from "@/server/groupInvites";
import { tellOwner, words } from "@/server/ownerTexts";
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
    const app = action === "remove" ? null : listInstallerApps().find((a) => a.id === body.id);
    const tenantId = listAccounts().find((x) => x.id === app?.accountId)?.tenantId;
    // One text about it: the super admin's own welcome for installers says the same, when it is on.
    if (tenantId && !(action === "approve" && welcomeSettings().installer.sms)) withTenant(tenantId, () => tellOwner("installer", words(action === "approve" ? "installerYes" : "installerNo")));
    if (app && action === "approve") void welcomeAccount("installer", { phone: app.phone, email: app.email ?? "", name: app.name, business: app.business ?? "" }).catch(() => undefined);
    addAudit({ type: "site", text: `Certified installer application: ${action}`, actor: guard.email });
    return NextResponse.json({ ok: true });
  }
  return NextResponse.json({ message: "Unknown action." }, { status: 400 });
}
