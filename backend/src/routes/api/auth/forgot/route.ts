import { NextResponse } from "next/server";
import { clientIp, limited } from "@/server/limit";
import { newSetupToken, platformSms, siteUrl } from "@/server/installers";
import { sendMail } from "@/server/mail";
import { askMemberReset, findMembers } from "@/server/memberReset";
import { addAudit, findAccountByLogin, phoneTail, saveAccount } from "@/server/store";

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

  const token = newSetupToken();
  saveAccount({ ...account, setupToken: token, setupTokenExpiresMs: Date.now() + LINK_MINUTES * 60_000, setupAllows: "password" });
  const link = `${siteUrl(request)}/set-password?t=${token}&reset=1`;
  const first = (account.name || "there").split(" ")[0];
  const viaEmail = login.includes("@") || !account.phone;
  const sent = viaEmail
    ? await sendMail(account.email, "Choose a new HotspotPro password",
        `Hello ${first},\n\nSomeone asked to reset the password for your HotspotPro account.\nChoose a new password here (the link works for one hour):\n${link}\n\nIf it was not you, ignore this email. Your password has not changed.\n`)
    : await platformSms(account.phone!, `HotspotPro: choose a new password here (works for 1 hour): ${link}`);
  addAudit({
    type: "password-reset-requested",
    text: `Password reset link ${sent ? "sent" : "could not be sent"} by ${viaEmail ? "email" : "SMS"}`,
    tenantId: account.tenantId,
    actor: account.email || account.phone || "",
  });
  return generic;
}
