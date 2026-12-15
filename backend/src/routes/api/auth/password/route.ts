import { NextResponse } from "next/server";
import { hashPassword, sessionFromRequest, verifyPassword } from "@/server/auth";
import { listAccounts, saveAccount } from "@/server/store";

// The owner sets or changes their own password: { currentPassword, newPassword }.
// The current password is needed only when the account already has one.
export async function POST(request: Request) {
  const session = sessionFromRequest(request);
  if (!session || session.role !== "admin" || session.st || session.via) {
    return NextResponse.json({ message: "Sign in as the business owner first." }, { status: 401 });
  }
  const body = (await request.json().catch(() => ({}))) as { currentPassword?: string; newPassword?: string };
  if (!body.newPassword || body.newPassword.length < 8) {
    return NextResponse.json({ message: "The new password must be at least 8 characters." }, { status: 400 });
  }
  if (body.newPassword.length > 200) return NextResponse.json({ message: "That password is too long." }, { status: 400 });
  const account = listAccounts().find((a) => a.id === session.sub);
  if (!account) return NextResponse.json({ message: "Sign in again." }, { status: 401 });
  if (account.passwordHash && !verifyPassword(body.currentPassword ?? "", account.passwordHash)) {
    return NextResponse.json({ message: "The current password is incorrect." }, { status: 403 });
  }
  saveAccount({ ...account, passwordHash: hashPassword(body.newPassword), passwordPending: undefined });
  return NextResponse.json({ success: true });
}
