import { NextResponse } from "next/server";
import { installerMode } from "@/server/installerAccess";
import { isResponse, ownClient, requireApproved, viewCookie } from "@/server/installers";
import { addAudit } from "@/server/store";

// Open a client's dashboard: only while still setting it up, or while the owner has help access open.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = requireApproved(request);
  if (isResponse(session)) return session;
  const { id } = await params;
  const tenant = ownClient(session, id);
  if (!tenant) return NextResponse.json({ message: "Not one of your clients." }, { status: 404 });
  const mode = installerMode(session.sub, id);
  if (!mode) {
    return NextResponse.json(
      { message: "Locked. This business belongs to the client now. Press Ask for access, then enter the code they give you.", locked: true },
      { status: 403 },
    );
  }
  addAudit({
    type: "installer-open",
    text: `Installer ${session.email} opened the dashboard (${tenant.handover === "setup" ? "setting up" : mode === "view" ? "help access, view only" : "help access, can make changes"})`,
    tenantId: id,
    actor: session.email,
  });
  const response = NextResponse.json({ success: true, mode, setup: tenant.handover === "setup", redirect: "/dashboards" });
  response.cookies.set(viewCookie(id));
  return response;
}
