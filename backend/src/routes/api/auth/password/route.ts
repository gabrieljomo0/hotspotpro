import { NextResponse } from "next/server";
import { createSessionToken, hashPassword, sessionCookie, sessionFromRequest, verifyPassword } from "@/server/auth";
import { tellPasswordChanged } from "@/server/ownerTexts";
import { ownPasswordChosen } from "@/server/defaultLogin";
import { findAccountByEmail, listAccounts, saveAccount } from "@/server/store";

// The owner sets or changes their own password: { currentPassword, newPassword }.
// The current password is needed only when the account already has one.
export async function POST(request: Request) {
  const session = sessionFromRequest(request);
  if (!session || session.role !== "admin" || session.st || session.via) {
    return NextResponse.json({ message: "Sign in as the business owner first." }, { status: 401 });
  }
  const body = (await request.json().catch(() => ({}))) as { currentPassword?: string; newPassword?: string; email?: string };
  if (!body.newPassword || body.newPassword.length < 8) {
    return NextResponse.json({ message: "The new password must be at least 8 characters." }, { status: 400 });
  }
  if (body.newPassword.length > 200) return NextResponse.json({ message: "That password is too long." }, { status: 400 });
  const account = listAccounts().find((a) => a.id === session.sub);
  if (!account) return NextResponse.json({ message: "Sign in again." }, { status: 401 });
  // Still on the default password from their installer: signed in with it a moment ago, so it is not asked again.
  // The email was typed by the installer too, so the owner says which one is theirs.
  let email = account.email;
  if (account.passwordPending) {
    if (typeof body.email !== "string") return NextResponse.json({ message: "Use \"Choose my own password\" at the top of the page." }, { status: 409 });
    email = body.email.trim().toLowerCase();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return NextResponse.json({ message: "That email does not look right." }, { status: 400 });
    if (!email && !account.phone) return NextResponse.json({ message: "Type your email address." }, { status: 400 });
    const other = email ? findAccountByEmail(email) : null;
    if (other && other.id !== account.id) return NextResponse.json({ message: "Another account already uses that email." }, { status: 409 });
    if (verifyPassword(body.newPassword, account.passwordHash)) return NextResponse.json({ message: "That is the default password. Choose a different one." }, { status: 400 });
  } else if (account.passwordHash && !verifyPassword(body.currentPassword ?? "", account.passwordHash)) {
    return NextResponse.json({ message: "The current password is incorrect." }, { status: 403 });
  }
  // Every other browser is signed out (to the second, like a sign-in's own time); this one gets a fresh sign-in.
  const signedOutAt = new Date(Math.floor(Date.now() / 1000) * 1000).toISOString();
  ownPasswordChosen(account);
  saveAccount({
    ...account, email, passwordHash: hashPassword(body.newPassword), signedOutAt,
    ...(account.passwordPending ? { passwordPending: undefined, defaultPassword: undefined, extraEmails: undefined, setupToken: undefined, setupTokenExpiresMs: undefined, resetAskedAt: undefined } : {}),
  });
  if (account.passwordHash) tellPasswordChanged(account.tenantId);
  const response = NextResponse.json({ success: true });
  response.cookies.set(sessionCookie(createSessionToken({
    sub: account.id, role: "admin", email: email || account.phone || "", tid: account.tenantId,
    sup: account.role === "superadmin" || undefined, ins: session.ins,
  })));
  return response;
}
