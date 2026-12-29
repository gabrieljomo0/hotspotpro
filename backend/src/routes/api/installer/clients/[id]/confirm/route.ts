import { NextResponse } from "next/server";
import { tryCode } from "@/server/installerAccess";
import { clientSummary, isResponse, ownClient, requireApproved } from "@/server/installers";
import { addAudit, getTenant } from "@/server/store";

// The client gave the installer their one-time code: POST { code }. Right: the business opens for a day.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = requireApproved(request);
  if (isResponse(session)) return session;
  const { id } = await params;
  const tenant = ownClient(session, id);
  if (!tenant) return NextResponse.json({ message: "Not one of your clients." }, { status: 404 });
  const { code } = (await request.json().catch(() => ({}))) as { code?: unknown };
  const why = tryCode(tenant, String(code ?? ""));
  if (why) return NextResponse.json({ message: why }, { status: 400 });
  addAudit({ type: "installer-support-on", text: `Installer ${session.email} entered the owner's code (can make changes, 24 hours)`, tenantId: id, actor: session.email });
  return NextResponse.json({ client: clientSummary(getTenant(id)!) });
}
