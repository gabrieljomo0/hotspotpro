import { NextResponse } from "next/server";
import { clientSummary, isResponse, ownClient, platformSms, requireApproved, siteUrl } from "@/server/installers";
import { installerMode, newSupportCode } from "@/server/installerAccess";
import { addAudit, getTenant, listAccounts } from "@/server/store";

const WAIT_MS = 10 * 60 * 1000;

// Ask the owner to be let in. They get a one-time code (on their dashboard and by text) to pass on, or press Confirm.
// The code itself is never sent back to the installer.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = requireApproved(request);
  if (isResponse(session)) return session;
  const { id } = await params;
  const tenant = ownClient(session, id);
  if (!tenant) return NextResponse.json({ message: "Not one of your clients." }, { status: 404 });
  if (tenant.handover === "setup") return NextResponse.json({ message: "You are still setting this business up, so you can open it already." }, { status: 409 });
  if (installerMode(session.sub, id) === "edit") return NextResponse.json({ message: "Access is open already." }, { status: 409 });
  if (tenant.installerLeft) return NextResponse.json({ message: "The client ended the connection with you. Only HotspotPro can bring it back." }, { status: 403 });
  const last = Date.parse(tenant.supportRequestedAt ?? "") || 0;
  if (Date.now() - last < WAIT_MS) return NextResponse.json({ message: "Already asked. Give the client a few minutes to answer." }, { status: 429 });

  const code = newSupportCode(id);
  const me = listAccounts().find((a) => a.id === session.sub);
  const owner = listAccounts().find((a) => a.id === tenant.ownerAccountId);
  const sent = owner?.phone
    ? await platformSms(
        owner.phone,
        `${me?.name || "The person who set up your business"} asks to work on "${tenant.name}" on HotspotPro. If you agree, give them this code: ${code}, or press Confirm in your dashboard: ${siteUrl(request)}/dashboards. If not, ignore this.`,
      )
    : false;
  addAudit({ type: "installer-help-request", text: `Installer ${session.email} asked for help access`, tenantId: id, actor: session.email });
  return NextResponse.json({ success: true, sent, client: clientSummary(getTenant(id)!) });
}
