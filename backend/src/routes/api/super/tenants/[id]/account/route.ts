import { NextResponse } from "next/server";
import { isDenied, requireSuper } from "@/server/superGuard";
import { markMoneyCodeSent, moneyCodeText, waitingMoneyCode } from "@/server/moneyCode";
import { newSetupToken, siteUrl } from "@/server/installers";
import { sendMail } from "@/server/mail";
import { addAudit, findAccountByEmail, getTenant, listAccounts, saveAccount } from "@/server/store";

// Super admin: help a business owner with their sign-in details. They always choose their own password.
//   { action: "change-email", email }                       -> email changed now, a "choose your password" link
//                                                              is emailed to the new address
//   { action: "money-code" }                               -> the code to confirm payment details, ready for WhatsApp
//   { action: "send-link", allow, email?, whatsapp? }       -> a link to change their password, email or both,
//                                                              emailed and/or ready to send on WhatsApp
// The link works for 3 days and only once. It is also returned so the super admin can copy it.
const LINK_HOURS = 72;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function waUrl(number: string, text: string) {
  let digits = number.replace(/[^0-9]/g, "");
  if (digits.startsWith("0") && digits.length === 10) digits = `233${digits.slice(1)}`; // Ghana local -> international
  return digits.length >= 9 ? `https://wa.me/${digits}?text=${encodeURIComponent(text)}` : null;
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  const { id } = await params;
  const tenant = getTenant(id);
  const account = listAccounts().find((a) => a.id === tenant?.ownerAccountId) ?? listAccounts().find((a) => a.tenantId === id && a.role === "admin");
  if (!tenant || !account) return NextResponse.json({ message: "No owner account found." }, { status: 404 });
  const body = (await request.json().catch(() => ({}))) as { action?: string; email?: string; allow?: string; whatsapp?: string };
  const first = (account.name || "there").split(" ")[0];
  const token = newSetupToken();

  if (body.action === "change-email") {
    const email = String(body.email ?? "").trim().toLowerCase();
    if (!EMAIL.test(email)) return NextResponse.json({ message: "Type a valid email address." }, { status: 400 });
    const other = findAccountByEmail(email);
    if (other && other.id !== account.id) return NextResponse.json({ message: "Another account already uses that email." }, { status: 409 });
    const old = account.email;
    saveAccount({ ...account, email, setupToken: token, setupTokenExpiresMs: Date.now() + LINK_HOURS * 3600_000, setupAllows: "password", resetAskedAt: undefined });
    const link = `${siteUrl(request)}/set-password?t=${token}&reset=1`;
    const sent = await sendMail(email, "Your HotspotPro sign-in email was changed",
      `Hello ${first},\n\nHotspotPro support changed the email you sign in with for "${tenant.name}" to ${email}.\nChoose your own password here (the link works for 3 days):\n${link}\n\nIf you did not ask for this, reply to this email.\n`);
    addAudit({ type: "owner-email-changed", text: `${guard.email} changed the sign-in email of "${tenant.name}" from ${old || "(none)"} to ${email}; password link ${sent ? "emailed" : "not emailed"}`, tenantId: id, actor: guard.email });
    const text = `Hello ${first}, HotspotPro support changed your sign-in email to ${email}. Choose your own password here (works for 3 days): ${link}`;
    return NextResponse.json({ email, link, emailed: sent, whatsappUrl: account.whatsapp || account.phone ? waUrl(account.whatsapp || account.phone || "", text) : null });
  }

  // The code a client needs before they set where the money goes, when it could not go by SMS.
  if (body.action === "money-code") {
    const wait = waitingMoneyCode(account);
    if (!wait) return NextResponse.json({ message: "That code no longer works. They can ask for a new one." }, { status: 409 });
    markMoneyCodeSent(id, true);
    addAudit({ type: "money-code", text: `${guard.email} opened the payment code of "${tenant.name}" to send it`, tenantId: id, actor: guard.email });
    const text = moneyCodeText(tenant.name, wait.code);
    return NextResponse.json({ link: text, whatsappUrl: account.phone ? waUrl(account.phone, text) : null });
  }

  if (body.action === "send-link") {
    const allow = body.allow === "email" || body.allow === "both" ? body.allow : "password";
    const to = String(body.email ?? "").trim().toLowerCase();
    if (to && !EMAIL.test(to)) return NextResponse.json({ message: "Type a valid email address to send the link to." }, { status: 400 });
    saveAccount({ ...account, setupToken: token, setupTokenExpiresMs: Date.now() + LINK_HOURS * 3600_000, setupAllows: allow, resetAskedAt: undefined });
    const link = `${siteUrl(request)}/set-password?t=${token}&reset=1`;
    const what = allow === "both" ? "your sign-in email and password" : allow === "email" ? "your sign-in email" : "your password";
    const sent = to
      ? await sendMail(to, "Update your HotspotPro sign-in details",
          `Hello ${first},\n\nYou can now change ${what} for "${tenant.name}" here (the link works for 3 days, once):\n${link}\n\nIf you did not ask for this, ignore this email. Nothing changes until you use the link.\n`)
      : false;
    const text = `Hello ${first}, here is your link to change ${what} for your HotspotPro account (works for 3 days, once): ${link}`;
    const whatsappUrl = body.whatsapp ? waUrl(body.whatsapp, text) : null;
    if (body.whatsapp && !whatsappUrl) return NextResponse.json({ message: "That WhatsApp number does not look right." }, { status: 400 });
    addAudit({ type: "owner-details-link", text: `${guard.email} made a link for "${tenant.name}" to change ${what}${to ? `; ${sent ? "emailed" : "could not email"} to ${to}` : ""}${whatsappUrl ? "; ready for WhatsApp" : ""}`, tenantId: id, actor: guard.email });
    return NextResponse.json({ link, emailed: sent, sentTo: to || null, whatsappUrl });
  }

  return NextResponse.json({ message: "Unknown action." }, { status: 400 });
}
