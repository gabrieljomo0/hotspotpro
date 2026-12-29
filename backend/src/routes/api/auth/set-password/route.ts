import { NextResponse } from "next/server";
import { ownPasswordChosen, readDefaultPassword } from "@/server/defaultLogin";
import { tellPasswordChanged } from "@/server/ownerTexts";
import { atLimit, clientIp, limited } from "@/server/limit";
import { openAccount } from "@/server/openAccount";
import { noteSignIn } from "@/server/signInDevices";
import { endSignup, signupByToken } from "@/server/signups";
import { memberByToken, saveMemberPassword } from "@/server/memberReset";
import { createSessionToken, hashPassword, hashPasswordAsync, recordFailedAttempt, signupOpen, sessionCookie, tooManyAttempts } from "@/server/auth";
import { addAudit, findAccountByEmail, findAccountByPhone, getTenant, listAccounts, saveAccount } from "@/server/store";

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
  // Somebody signing up: their account is opened when they save a password.
  const signup = signupByToken(token);
  if (signup) return NextResponse.json({ name: "", businessName: "", phone: signup.phone, email: signup.email, allows: "password", signup: true, country: signup.country ?? "" });
  const account = byToken(token);
  if (!account) return NextResponse.json({ message: "This link has expired or was already used. Have an account? Go to sign in and choose \"Forgot password\". New here? Sign up again to get a new link." }, { status: 404 });
  const tenant = getTenant(account.tenantId);
  return NextResponse.json({ name: account.name ?? "", businessName: tenant?.name ?? "", phone: account.phone ?? "", email: account.passwordPending && (account.setupAllows ?? "password") === "password" ? "" : account.email ?? "", allows: account.setupAllows ?? "password", first: !!account.passwordPending });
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
  if (signupByToken(String(body.token ?? ""))) {
    const chosen = String(body.password ?? ""), ip = clientIp(request);
    const no = (message: string, status = 400) => NextResponse.json({ message }, { status });
    if (chosen.length < 8) return no("The password must be at least 8 characters.");
    if (chosen.length > 200) return no("That password is too long.");
    if (!signupOpen()) return no("New sign-ups are switched off on this site. Ask the administrator for an account.", 403);
    if (atLimit(`registered|${ip}`, 20, 10 * 60_000)) return no("Too many attempts. Wait a few minutes and try again.", 429);
    const passwordHash = await hashPasswordAsync(chosen);
    // Read again: meanwhile the button may have been pressed twice.
    const signup = signupByToken(String(body.token));
    if (!signup || (signup.email ? findAccountByEmail(signup.email) : findAccountByPhone(signup.phone))) return no("This account is open already. Sign in with your password.", 409);
    endSignup(signup);
    limited(`registered|${ip}`, 20, 10 * 60_000);
    return openAccount(request, { email: signup.email, phone: signup.phone, passwordHash, ip, country: signup.country, ref: signup.ref, detailsLater: true, redirect: signup.next ?? "/dashboards" });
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
  let email = account.email, extra = account.extraEmails;
  // A business that was set up for them: the email their installer typed is dropped, and only their own is kept.
  if (account.passwordPending && allows === "password") {
    if (password === readDefaultPassword(account)) return NextResponse.json({ message: "That is the default password. Choose a different one." }, { status: 400 });
    const wanted = String(body.email ?? "").trim().toLowerCase();
    if (wanted && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(wanted)) return NextResponse.json({ message: "Type a valid email address." }, { status: 400 });
    if (!wanted && !account.phone) return NextResponse.json({ message: "Type your email address." }, { status: 400 });
    const other = wanted ? findAccountByEmail(wanted) : null;
    if (other && other.id !== account.id) return NextResponse.json({ message: "Another account already uses that email." }, { status: 409 });
    email = wanted;
    extra = undefined;
  }
  if (allows !== "password" && typeof body.email === "string" && body.email.trim()) {
    const wanted = body.email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(wanted)) return NextResponse.json({ message: "Type a valid email address." }, { status: 400 });
    const other = findAccountByEmail(wanted);
    if (other && other.id !== account.id) return NextResponse.json({ message: "Another account already uses that email." }, { status: 409 });
    email = wanted;
  }
  const { setupToken: _t, setupTokenExpiresMs: _e, passwordPending: _p, setupAllows: _a, resetAskedAt: _r, defaultPassword: _d, ...rest } = account;
  void _d;
  ownPasswordChosen(account);
  void _t; void _e; void _p; void _a;
  // A new password signs every other browser out (to the second, like a sign-in's own time); this one gets a fresh sign-in below.
  const signedOutAt = new Date(Math.floor(Date.now() / 1000) * 1000).toISOString();
  // A first password link only ever goes to their phone (or by the super admin), so it says who they are.
  saveAccount({ ...rest, ...(account.passwordPending ? { moneyOk: true, moneyCode: undefined } : {}), email, extraEmails: extra, ...(password ? { passwordHash: hashPassword(password), signedOutAt } : {}), lastLoginAt: new Date().toISOString() });
  const changed = [email !== account.email ? `email to ${email}` : "", password ? "password" : ""].filter(Boolean).join(" and ");
  addAudit({ type: "owner-password-set", text: `${account.phone || email} ${changed ? `changed their ${changed}` : "used their link"} and signed in`, tenantId: account.tenantId, actor: account.phone || email });
  if (password && !account.passwordPending) tellPasswordChanged(account.tenantId);
  const isSuper = account.role === "superadmin";
  const response = NextResponse.json({ success: true, role: "admin", super: isSuper, redirect: isSuper ? "/super-admin" : "/dashboards" });
  response.cookies.set(sessionCookie(createSessionToken({ sub: account.id, role: "admin", email: email || account.phone || "", tid: account.tenantId, sup: isSuper || undefined })));
  noteSignIn(request, response, account, { quiet: true });
  return response;
}
