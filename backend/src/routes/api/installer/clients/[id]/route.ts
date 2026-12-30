import { NextResponse } from "next/server";
import { endConnection } from "@/server/installerAccess";
import { isResponse, ownClient, requireApproved } from "@/server/installers";
import { addAudit, listAccounts } from "@/server/store";

// The installer stops working with a client: it leaves their list and they can no longer ask for access.
// The client's business stays as it is; the super admin can give it to an installer again.
export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = requireApproved(request);
  if (isResponse(session)) return session;
  const { id } = await params;
  const tenant = ownClient(session, id);
  if (!tenant) return NextResponse.json({ message: "Not one of your clients." }, { status: 404 });
  if (tenant.handover === "setup") return NextResponse.json({ message: "Hand this business over to the client first." }, { status: 409 });
  if (tenant.installerLeft !== "client" && listAccounts().some((a) => a.id === tenant.ownerAccountId && a.passwordPending)) {
    return NextResponse.json({ message: "The client still uses the default password. Give them the sign-in details, and stop after they choose their own." }, { status: 409 });
  }
  endConnection(id, "installer");
  addAudit({ type: "installer-left", text: `Installer ${session.email} stopped working with "${tenant.name}"`, tenantId: id, actor: session.email });
  return NextResponse.json({ success: true });
}
