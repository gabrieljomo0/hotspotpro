import { NextResponse } from "next/server";
import { isDenied, requireSuper } from "@/server/superGuard";
import { addAudit } from "@/server/store";
import { inviteToGroup } from "@/server/groupInvites";
import { decideInstallerApp, listInstallerApps } from "@/server/certifiedInstallers";

// Super admin → Installers. GET: every application. POST { action: "approve" | "reject" | "remove", id }.
export async function GET(request: Request) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  return NextResponse.json({ applications: listInstallerApps() });
}

export async function POST(request: Request) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  const body = (await request.json().catch(() => ({}))) as { action?: string; id?: string };
  const action = body.action;
  if ((action === "approve" || action === "reject" || action === "remove") && typeof body.id === "string") {
    if (!decideInstallerApp(body.id, action)) return NextResponse.json({ message: "Not found." }, { status: 404 });
    const app = action === "approve" ? listInstallerApps().find((a) => a.id === body.id) : null;
    if (app) void inviteToGroup("installer", app.phone, app.name).catch(() => false);
    addAudit({ type: "site", text: `Certified installer application: ${action}`, actor: guard.email });
    return NextResponse.json({ ok: true });
  }
  return NextResponse.json({ message: "Unknown action." }, { status: 400 });
}
