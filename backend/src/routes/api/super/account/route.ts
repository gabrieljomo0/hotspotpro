import { NextResponse } from "next/server";
import { createSessionToken, hashPassword, sessionCookie, verifyPassword } from "@/server/auth";
import { isDenied, requireSuper } from "@/server/superGuard";
import { addAudit, findAccountByEmail, listAccounts, saveAccount } from "@/server/store";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function me(sub: string) {
  return listAccounts().find((a) => a.id === sub && a.role === "superadmin") ?? null;
}

// The super admin's own sign-in details.
export async function GET(request: Request) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  const account = me(guard.sub);
  if (!account) return NextResponse.json({ message: "Open this while signed in as the super admin (not 'View as')." }, { status: 404 });
  return NextResponse.json({ name: account.name ?? "", email: account.email, phone: account.phone ?? "", lastLoginAt: account.lastLoginAt ?? null, createdAt: account.createdAt });
}

// PATCH { currentPassword, email?, name?, newPassword? }: change the super admin's sign-in email, name or password.
export async function PATCH(request: Request) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  const account = me(guard.sub);
  if (!account) return NextResponse.json({ message: "Open this while signed in as the super admin." }, { status: 404 });
  const body = (await request.json().catch(() => ({}))) as { currentPassword?: string; email?: string; name?: string; newPassword?: string };
  if (!verifyPassword(String(body.currentPassword ?? ""), account.passwordHash)) {
    return NextResponse.json({ message: "Your current password is not right." }, { status: 403 });
  }
  const next = { ...account };
  const changes: string[] = [];
  if (typeof body.email === "string" && body.email.trim().toLowerCase() !== account.email) {
    const email = body.email.trim().toLowerCase();
    if (!EMAIL.test(email)) return NextResponse.json({ message: "That email does not look right." }, { status: 400 });
    const taken = findAccountByEmail(email);
    if (taken && taken.id !== account.id) return NextResponse.json({ message: "Another account already uses that email." }, { status: 409 });
    next.email = email;
    changes.push("email");
  }
  if (typeof body.name === "string" && body.name.trim() && body.name.trim() !== (account.name ?? "")) {
    next.name = body.name.trim().slice(0, 80);
    changes.push("name");
  }
  if (typeof body.newPassword === "string" && body.newPassword) {
    if (body.newPassword.length < 8) return NextResponse.json({ message: "The new password must be at least 8 characters." }, { status: 400 });
    if (body.newPassword.length > 200) return NextResponse.json({ message: "That password is too long." }, { status: 400 });
    next.passwordHash = hashPassword(body.newPassword);
    // Every other browser is signed out (to the second, like a sign-in's own time); this one gets a fresh sign-in below.
    next.signedOutAt = new Date(Math.floor(Date.now() / 1000) * 1000).toISOString();
    changes.push("password");
  }
  if (!changes.length) return NextResponse.json({ message: "Nothing to change." }, { status: 400 });
  saveAccount(next);
  addAudit({ type: "super-account", text: `Super admin changed their ${changes.join(", ")}`, actor: next.email || guard.email });
  const response = NextResponse.json({ ok: true, email: next.email, name: next.name ?? "", changed: changes });
  if (changes.includes("password")) {
    response.cookies.set(sessionCookie(createSessionToken({ sub: next.id, role: "admin", email: next.email || next.phone || "", tid: next.tenantId, sup: true })));
  }
  return response;
}
