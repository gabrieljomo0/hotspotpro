import { NextResponse } from "next/server";
import { sessionFromRequest, verifyPassword } from "@/server/auth";
import { addAudit, findAccountByEmail, listAccounts, saveAccount } from "@/server/store";

// Profile settings → Emails: the owner's sign-in emails. Up to three; the first is the primary
// (password resets and billing go there) and any of them signs in.
//   GET → { emails, hasPassword }
//   PUT { emails: string[], currentPassword } → saves them (the password is asked so nobody who
//       finds a signed-in screen can add their own email to the account).
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MAX = 3;

function ownAccount(request: Request) {
  const session = sessionFromRequest(request);
  // Only the owner, signed in as themselves (not a system user or someone helping).
  if (!session || session.role !== "admin" || session.st || session.via) return null;
  return listAccounts().find((a) => a.id === session.sub) ?? null;
}

const emailsOf = (a: { email?: string; extraEmails?: string[] }) => [a.email ?? "", ...(a.extraEmails ?? [])].filter(Boolean);

export async function GET(request: Request) {
  const account = ownAccount(request);
  if (!account) return NextResponse.json({ message: "Only the business owner can do this." }, { status: 401 });
  return NextResponse.json({ emails: emailsOf(account), hasPassword: !!account.passwordHash }, { headers: { "cache-control": "no-store" } });
}

export async function PUT(request: Request) {
  const account = ownAccount(request);
  if (!account) return NextResponse.json({ message: "Only the business owner can do this." }, { status: 401 });
  const body = (await request.json().catch(() => ({}))) as { emails?: unknown; currentPassword?: unknown };
  if (!Array.isArray(body.emails)) return NextResponse.json({ message: "Send the list of emails." }, { status: 400 });
  const emails = body.emails.map((e) => String(e ?? "").trim().toLowerCase()).filter(Boolean);
  if (emails.length === 0) return NextResponse.json({ message: "Keep at least one email." }, { status: 400 });
  if (emails.length > MAX) return NextResponse.json({ message: `Up to ${MAX} emails.` }, { status: 400 });
  if (new Set(emails).size !== emails.length) return NextResponse.json({ message: "The same email is in the list twice." }, { status: 400 });
  const bad = emails.find((e) => e.length > 200 || !EMAIL.test(e));
  if (bad) return NextResponse.json({ message: `"${bad}" does not look like an email.` }, { status: 400 });
  for (const e of emails) {
    const other = findAccountByEmail(e);
    if (other && other.id !== account.id) return NextResponse.json({ message: `${e} is already used by another account.` }, { status: 409 });
  }
  if (account.passwordHash && !verifyPassword(String(body.currentPassword ?? ""), account.passwordHash)) {
    return NextResponse.json({ message: "Your password is not correct." }, { status: 403 });
  }
  const [primary, ...extra] = emails;
  saveAccount({ ...account, email: primary, extraEmails: extra });
  addAudit({ type: "account-emails", text: `${primary} changed their sign-in emails (${emails.length})`, tenantId: account.tenantId, actor: primary });
  return NextResponse.json({ emails, hasPassword: !!account.passwordHash });
}
