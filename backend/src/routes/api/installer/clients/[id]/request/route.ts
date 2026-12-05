import { NextResponse } from "next/server";
import { clientSummary, isResponse, ownClient, platformSms, requireInstaller, siteUrl } from "@/server/installers";
import { addAudit, getTenant, listAccounts, updateTenant } from "@/server/store";

const WAIT_MS = 10 * 60 * 1000;

// Ask the owner for help access. They decide in Settings → Installer support.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = requireInstaller(request);
  if (isResponse(session)) return session;
  const { id } = await params;
  const tenant = ownClient(session, id);
  if (!tenant) return NextResponse.json({ message: "Not one of your clients." }, { status: 404 });
  if (tenant.handover === "setup") return NextResponse.json({ message: "You are still setting this business up, so you can open it already." }, { status: 409 });
  const last = Date.parse(tenant.supportRequestedAt ?? "") || 0;
  if (Date.now() - last < WAIT_MS) return NextResponse.json({ message: "Already asked. Give the client a few minutes to answer." }, { status: 429 });

  updateTenant(id, { supportRequestedAt: new Date().toISOString() });
  const me = listAccounts().find((a) => a.id === session.sub);
  const owner = listAccounts().find((a) => a.id === tenant.ownerAccountId);
  const sent = owner?.phone
    ? await platformSms(
        owner.phone,
        `${me?.name || "The person who set up your business"} is asking for Support access to your HotspotPro dashboard. To allow it, open Settings > Support access: ${siteUrl(request)}/dashboards/settings/support-access`,
      )
    : false;
  addAudit({ type: "installer-help-request", text: `Installer ${session.email} asked for help access`, tenantId: id, actor: session.email });
  return NextResponse.json({ success: true, sent, client: clientSummary(getTenant(id)!) });
}
