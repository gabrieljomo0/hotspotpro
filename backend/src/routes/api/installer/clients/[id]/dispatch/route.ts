import { NextResponse } from "next/server";
import { welcomeAccount } from "@/server/groupInvites";
import { clientSummary, isResponse, newSetupToken, ownClient, platformSms, requireInstaller, siteUrl, viewCookie } from "@/server/installers";
import { addAudit, getTenant, listAccounts, saveAccount, updateTenant } from "@/server/store";

const LINK_DAYS = 7;

// Hand the finished business to its owner: they get a link to choose their password and sign in,
// and the installer's access ends (until the owner opens help access). Also re-sends the link
// while the owner has not signed in yet.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = requireInstaller(request);
  if (isResponse(session)) return session;
  const { id } = await params;
  const tenant = ownClient(session, id);
  if (!tenant) return NextResponse.json({ message: "Not one of your clients." }, { status: 404 });
  const owner = listAccounts().find((a) => a.id === tenant.ownerAccountId);
  if (!owner) return NextResponse.json({ message: "This business has no owner account." }, { status: 409 });
  const resend = tenant.handover === "done";
  if (resend && !owner.passwordPending) {
    return NextResponse.json({ message: "The client already signed in. They manage their own password now." }, { status: 409 });
  }

  const token = newSetupToken();
  saveAccount({ ...owner, setupToken: token, setupTokenExpiresMs: Date.now() + LINK_DAYS * 86400000, setupAllows: "password" });
  // For now the person who built it keeps working on it after handover: Support access starts open
  // ("can make changes", until the owner turns it off). The owner sees it and can close it at any time.
  if (!resend) {
    const now = new Date().toISOString();
    updateTenant(id, { handover: "done", handedOverAt: now, support: { mode: "edit", untilMs: null, grantedAt: now }, supportRequestedAt: undefined });
  }

  const link = `${siteUrl(request)}/set-password?t=${token}`;
  const first = (owner.name || "there").split(" ")[0];
  const sent = owner.phone
    ? await platformSms(owner.phone, `Hi ${first}, your WiFi business "${tenant.name}" on HotspotPro is ready. Choose your password and sign in here: ${link}`)
    : false;
  if (!resend) void welcomeAccount("owner", { phone: owner.phone ?? "", email: owner.email ?? "", name: owner.name ?? "", business: tenant.name }).catch(() => undefined);
  addAudit({
    type: resend ? "installer-handover-resent" : "installer-handover",
    text: resend ? `Installer ${session.email} re-sent the sign-in link` : `Installer ${session.email} handed "${tenant.name}" over to its owner`,
    tenantId: id,
    actor: session.email,
  });
  // The link is only shown to the installer when the text could not be sent, so they can pass it on.
  const response = NextResponse.json({ success: true, sent, link: sent ? undefined : link, client: clientSummary(getTenant(id)!) });
  response.cookies.set(viewCookie("", 0));
  return response;
}
