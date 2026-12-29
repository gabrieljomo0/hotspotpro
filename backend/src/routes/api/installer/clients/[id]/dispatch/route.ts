import { NextResponse } from "next/server";
import { welcomeAccount } from "@/server/groupInvites";
import { clientSummary, isResponse, newSetupToken, ownClient, platformSms, requireApproved, siteUrl, viewCookie } from "@/server/installers";
import { readDefaultPassword, setDefaultPassword } from "@/server/defaultLogin";
import { sendMail } from "@/server/mail";
import { addAudit, getTenant, listAccounts, saveAccount, updateTenant } from "@/server/store";

const LINK_DAYS = 7;

// Hand the finished business to its owner: they get a link to choose their password and sign in,
// and the installer's access ends (until the owner opens help access). Also re-sends the link
// while the owner has not signed in yet.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = requireApproved(request);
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

  // The default sign-in the installer passes on (see ../login). The client can change it at any time.
  if (!readDefaultPassword(owner)) setDefaultPassword(owner);
  const token = newSetupToken();
  saveAccount({ ...listAccounts().find((a) => a.id === owner.id)!, setupToken: token, setupTokenExpiresMs: Date.now() + LINK_DAYS * 86400000, setupAllows: "password" });
  // From here on it is the owner's: the installer is out until the owner lets them in (see the request route).
  if (!resend) {
    const now = new Date().toISOString();
    updateTenant(id, { handover: "done", handedOverAt: now, support: null, supportCode: undefined, supportRequestedAt: undefined });
  }

  const link = `${siteUrl(request)}/set-password?t=${token}`;
  const first = (owner.name || "there").split(" ")[0];
  const text = `Hi ${first}, your WiFi business "${tenant.name}" on HotspotPro is ready. Your username is your phone number, ${owner.phone}. Choose your password here: ${link}`;
  const sent = !!owner.phone && await platformSms(owner.phone, text);
  // The email was typed by the installer, so it gets the default details they have anyway, never the link to choose a password.
  if (!resend && owner.email) {
    void sendMail(owner.email, `Your WiFi business "${tenant.name}" is ready`,
      `Hello ${first},\n\nSign in: ${siteUrl(request)}/login\nUsername: ${[owner.email, owner.phone].filter(Boolean).join(" or ")}\nPassword: ${readDefaultPassword(listAccounts().find((a) => a.id === owner.id)!)}\n\nPlease change the password after you sign in.\n`).catch(() => undefined);
  }
  if (!resend) void welcomeAccount("owner", { phone: owner.phone ?? "", email: owner.email ?? "", name: owner.name ?? "", business: tenant.name }).catch(() => undefined);
  addAudit({
    type: resend ? "installer-handover-resent" : "installer-handover",
    text: resend ? `Installer ${session.email} re-sent the sign-in link` : `Installer ${session.email} handed "${tenant.name}" over to its owner`,
    tenantId: id,
    actor: session.email,
  });
  const response = NextResponse.json({ success: true, sent, client: clientSummary(getTenant(id)!) });
  response.cookies.set(viewCookie("", 0));
  return response;
}
