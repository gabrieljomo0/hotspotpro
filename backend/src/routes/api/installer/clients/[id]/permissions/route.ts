import { NextResponse } from "next/server";
import { CLIENT_PERM_NAMES, cleanClientOff } from "@/server/installerAccess";
import { clientSummary, isResponse, ownClient, requireInstaller } from "@/server/installers";
import { addAudit, getTenant, updateTenant } from "@/server/store";

// What the client may use in the business that was set up for them: PUT { off: ["agents", ...] }.
// Configuration is never the client's, so it is not one of the choices.
export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = requireInstaller(request);
  if (isResponse(session)) return session;
  const { id } = await params;
  if (!ownClient(session, id)) return NextResponse.json({ message: "Not one of your clients." }, { status: 404 });
  const off = cleanClientOff(((await request.json().catch(() => ({}))) as { off?: unknown }).off);
  if (!off) return NextResponse.json({ message: "Leave the client at least one part to use." }, { status: 400 });
  updateTenant(id, { clientOff: off });
  addAudit({
    type: "installer-permissions",
    text: `Installer ${session.email} changed what the owner can use: ${off.length ? `without ${off.map((p) => CLIENT_PERM_NAMES[p]).join(", ")}` : "everything except Configuration"}`,
    tenantId: id,
    actor: session.email,
  });
  return NextResponse.json({ client: clientSummary(getTenant(id)!) });
}
