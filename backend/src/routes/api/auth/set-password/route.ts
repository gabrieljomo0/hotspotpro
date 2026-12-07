import { NextResponse } from "next/server";
import { clientIp } from "@/server/limit";
import { createSessionToken, hashPassword, recordFailedAttempt, sessionCookie, tooManyAttempts } from "@/server/auth";
import { addAudit, getTenant, listAccounts, saveAccount } from "@/server/store";

// The link an installer's client gets at handover: choose your password, then you are signed in.

function byToken(token: string) {
  if (!token || token.length < 20) return null;
  const account = listAccounts().find((a) => a.setupToken === token);
  if (!account || !account.setupTokenExpiresMs || account.setupTokenExpiresMs < Date.now()) return null;
  return account;
}

export async function GET(request: Request) {
  const token = new URL(request.url).searchParams.get("t") ?? "";
  const account = byToken(token);
  if (!account) return NextResponse.json({ message: "This link has expired or was already used. Go to sign in and choose \"Forgot password\" to get a new one." }, { status: 404 });
  const tenant = getTenant(account.tenantId);
  return NextResponse.json({ name: account.name ?? "", businessName: tenant?.name ?? "", phone: account.phone ?? "" });
}

//   POST { token, password }
export async function POST(request: Request) {
  const key = `set-password|${clientIp(request)}`;
  if (tooManyAttempts(key)) return NextResponse.json({ message: "Too many attempts. Wait a few minutes and try again." }, { status: 429 });
  const body = (await request.json().catch(() => ({}))) as { token?: string; password?: string };
  const account = byToken(String(body.token ?? ""));
  if (!account) {
    recordFailedAttempt(key);
    return NextResponse.json({ message: "This link has expired or was already used. Go to sign in and choose \"Forgot password\" to get a new one." }, { status: 404 });
  }
  const password = String(body.password ?? "");
  if (password.length < 8) return NextResponse.json({ message: "The password must be at least 8 characters." }, { status: 400 });
  if (password.length > 200) return NextResponse.json({ message: "That password is too long." }, { status: 400 });
  const { setupToken: _t, setupTokenExpiresMs: _e, passwordPending: _p, ...rest } = account;
  void _t; void _e; void _p;
  saveAccount({ ...rest, passwordHash: hashPassword(password), lastLoginAt: new Date().toISOString() });
  addAudit({ type: "owner-password-set", text: `${account.phone || account.email} chose their password and signed in`, tenantId: account.tenantId, actor: account.phone || account.email });
  const isSuper = account.role === "superadmin";
  const response = NextResponse.json({ success: true, role: "admin", super: isSuper, redirect: isSuper ? "/super-admin" : "/dashboards" });
  response.cookies.set(sessionCookie(createSessionToken({ sub: account.id, role: "admin", email: account.email || account.phone || "", tid: account.tenantId, sup: isSuper || undefined })));
  return response;
}
