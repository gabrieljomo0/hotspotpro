import { NextResponse } from "next/server";
import { tellPasswordChanged } from "@/server/ownerTexts";
import { clientIp } from "@/server/limit";
import { memberByToken, saveMemberPassword } from "@/server/memberReset";
import { createSessionToken, hashPassword, recordFailedAttempt, sessionCookie, tooManyAttempts } from "@/server/auth";
import { addAudit, findAccountByEmail, getTenant, listAccounts, saveAccount } from "@/server/store";

// The link an installer's client gets at handover: choose your password, then you are signed in.

function byToken(token: string) {
  if (!token || token.length < 20) return null;
  const account = listAccounts().find((a) => a.setupToken === token);
  if (!account || !account.setupTokenExpiresMs || account.setupTokenExpiresMs < Date.now()) return null;
  return account;
}

export async function GET(request: Request) {
  const token = new URL(request.url).searchParams.get("t") ?? "";
  // An agent or system user who forgot their password.
  const member = memberByToken(token);
  if (member) return NextResponse.json({ name: member.row.name ?? "", businessName: member.tenant.name ?? "", phone: "", email: member.row.email ?? "", allows: "password", member: true });
  const account = byToken(token);
  if (!account) return NextResponse.json({ message: "This link has expired or was already used. Go to sign in and choose \"Forgot password\" to get a new one." }, { status: 404 });
  const tenant = getTenant(account.tenantId);
  return NextResponse.json({ name: account.name ?? "", businessName: tenant?.name ?? "", phone: account.phone ?? "", email: account.email ?? "", allows: account.setupAllows ?? "password" });
}

//   POST { token, password }
export async function POST(request: Request) {
  const key = `set-password|${clientIp(request)}`;
  if (tooManyAttempts(key)) return NextResponse.json({ message: "Too many attempts. Wait a few minutes and try again." }, { status: 429 });
  const body = (await request.json().catch(() => ({}))) as { token?: string; password?: string; email?: string };
  if (memberByToken(String(body.token ?? ""))) {
    const chosen = String(body.password ?? "");
    if (chosen.length < 8) return NextResponse.json({ message: "The password must be at least 8 characters." }, { status: 400 });
    if (chosen.length > 200) return NextResponse.json({ message: "That password is too long." }, { status: 400 });
    // They sign in with it next, so the checks at sign-in (blocked phone, access switched off) still count.
    if (await saveMemberPassword(String(body.token), chosen)) return NextResponse.json({ success: true, redirect: "/login?changed=1" });
  }
  const account = byToken(String(body.token ?? ""));
  if (!account) {
    recordFailedAttempt(key);
    return NextResponse.json({ message: "This link has expired or was already used. Go to sign in and choose \"Forgot password\" to get a new one." }, { status: 404 });
  }
  const allows = account.setupAllows ?? "password";
  const password = String(body.password ?? "");
  const passwordNeeded = allows !== "email";
  if (passwordNeeded || password) {
    if (password.length < 8) return NextResponse.json({ message: "The password must be at least 8 characters." }, { status: 400 });
    if (password.length > 200) return NextResponse.json({ message: "That password is too long." }, { status: 400 });
  }
  let email = account.email;
  if (allows !== "password" && typeof body.email === "string" && body.email.trim()) {
    const wanted = body.email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(wanted)) return NextResponse.json({ message: "Type a valid email address." }, { status: 400 });
    const other = findAccountByEmail(wanted);
    if (other && other.id !== account.id) return NextResponse.json({ message: "Another account already uses that email." }, { status: 409 });
    email = wanted;
  }
  const { setupToken: _t, setupTokenExpiresMs: _e, passwordPending: _p, setupAllows: _a, resetAskedAt: _r, ...rest } = account;
  void _t; void _e; void _p; void _a;
  // A new password signs every other browser out (to the second, like a sign-in's own time); this one gets a fresh sign-in below.
  const signedOutAt = new Date(Math.floor(Date.now() / 1000) * 1000).toISOString();
  saveAccount({ ...rest, email, ...(password ? { passwordHash: hashPassword(password), signedOutAt } : {}), lastLoginAt: new Date().toISOString() });
  const changed = [email !== account.email ? `email to ${email}` : "", password ? "password" : ""].filter(Boolean).join(" and ");
  addAudit({ type: "owner-password-set", text: `${account.phone || email} ${changed ? `changed their ${changed}` : "used their link"} and signed in`, tenantId: account.tenantId, actor: account.phone || email });
  if (password && !account.passwordPending) tellPasswordChanged(account.tenantId);
  const isSuper = account.role === "superadmin";
  const response = NextResponse.json({ success: true, role: "admin", super: isSuper, redirect: isSuper ? "/super-admin" : "/dashboards" });
  response.cookies.set(sessionCookie(createSessionToken({ sub: account.id, role: "admin", email: email || account.phone || "", tid: account.tenantId, sup: isSuper || undefined })));
  return response;
}
