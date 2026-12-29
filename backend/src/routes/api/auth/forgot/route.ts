import { NextResponse } from "next/server";
import { clientIp, limited } from "@/server/limit";
import { newSetupToken, platformSms, siteUrl } from "@/server/installers";
import { sendMail } from "@/server/mail";
import { askMemberReset, findMembers } from "@/server/memberReset";
import { addAudit, findAccountByLogin, listAccounts, phoneTail, saveAccount, type AccountRecord } from "@/server/store";

const LINK_MINUTES = 60;

// "Forgot password": owners, agents and system users type their email or phone and get a one-hour link to
// choose a new password (the same /set-password page an installer's client uses).
// The answer is the same whether or not the account exists, so nobody can probe for accounts.
//   POST { login } or { agentId } (from an agent's own sign-in link)
export async function POST(request: Request) {
  // Many people can share one address (a phone network).
  if (limited(`forgot|${clientIp(request)}`, 30, 10 * 60_000)) return NextResponse.json({ message: "Too many requests. Wait a few minutes and try again." }, { status: 429 });
  const body = (await request.json().catch(() => ({}))) as { login?: string; agentId?: string };
  const login = String(body.login ?? "").trim().toLowerCase();
  const agentId = String(body.agentId ?? "").slice(0, 100) || undefined;
  if (!login && !agentId) return NextResponse.json({ message: "Type the email or phone number you sign in with." }, { status: 400 });

  const generic = NextResponse.json({
    success: true,
    message: "If that account exists, we have sent a link to choose a new password. It works for one hour. Agents and staff: if nothing comes, ask your admin for a new password.",
  });
  // At most three links for one person in ten minutes, so nobody can be flooded with texts.
  if (limited(`forgot-to|${agentId ?? (phoneTail(login) || login.slice(0, 120))}`, 3, 10 * 60_000)) return generic;
  // Not waited for, so the answer takes as long for a name nobody has.
  for (const member of findMembers(login, agentId)) void askMemberReset(member, siteUrl(request), login.includes("@")).catch((error) => console.error("[forgot]", error));
  if (agentId) return generic;
  const account = findAccountByLogin(login);
  if (!account || (account.role !== "admin" && account.role !== "superadmin")) return generic;

  void sendOwnerLink(account, login, siteUrl(request)).catch((error) => console.error("[forgot]", error));
  return generic;
}

/** A one-hour link to the owner, by email or text. */
async function sendOwnerLink(account: AccountRecord, login: string, site: string) {
  const token = newSetupToken();
  saveAccount({ ...account, setupToken: token, setupTokenExpiresMs: Date.now() + LINK_MINUTES * 60_000, setupAllows: "password" });
  const link = `${site}/set-password?t=${token}&reset=1`;
  const first = (account.name || "there").split(" ")[0];
  // Before their first password, the email is only what their installer typed: no link goes there.
  const byEmail = async () => !account.passwordPending && account.email.includes("@") && await sendMail(account.email, "Choose a new HotspotPro password",
        `Hello ${first},\n\nSomeone asked to reset the password for your HotspotPro account.\nChoose a new password here (the link works for one hour):\n${link}\n\nIf it was not you, ignore this email. Your password has not changed.\n`);
  const bySms = async () => !!account.phone && await platformSms(account.phone, `HotspotPro: choose a new password here (works for 1 hour): ${link}`);
  // The way they typed first, then the other one.
  const ways = [{ name: "email", send: byEmail }, { name: "SMS", send: bySms }];
  if (!login.includes("@")) ways.reverse();
  let sent = "";
  for (const way of ways) if (!sent && await way.send()) sent = way.name;
  // Nothing could be sent: the super admin sees it under Requests and sends the link on WhatsApp.
  const now = listAccounts().find((a) => a.id === account.id);
  if (now?.setupToken === token) saveAccount({ ...now, resetAskedAt: sent ? undefined : new Date().toISOString() });
  addAudit({
    type: "password-reset-requested",
    text: sent ? `Password reset link sent by ${sent}` : "Password reset link could not be sent; waiting under Requests",
    tenantId: account.tenantId,
    actor: account.email || account.phone || "",
  });
}
