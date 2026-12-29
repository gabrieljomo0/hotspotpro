import { NextResponse } from "next/server";
import { readDefaultPassword, setDefaultPassword } from "@/server/defaultLogin";
import { isResponse, ownClient, requireApproved, siteUrl } from "@/server/installers";
import { addAudit, findAccountByEmail, listAccounts, saveAccount, type AccountRecord } from "@/server/store";

// The sign-in details of a client who was handed their business, for the installer to pass on:
//   GET                       -> { link, phone, email, password }
//   PUT { password?, email? } -> a default password of their choice (or a new one), and the client's email
// Only until the client changes the password. After that the installer can only ask for access.
type Params = { params: Promise<{ id: string }> };

async function find(request: Request, { params }: Params) {
  const session = requireApproved(request);
  if (isResponse(session)) return session;
  const tenant = ownClient(session, (await params).id);
  if (!tenant) return NextResponse.json({ message: "Not one of your clients." }, { status: 404 });
  if (tenant.handover !== "done") return NextResponse.json({ message: "Hand the business over first." }, { status: 409 });
  const owner = listAccounts().find((a) => a.id === tenant.ownerAccountId);
  if (!owner?.passwordPending) return NextResponse.json({ message: "The client changed their password. Ask them for access instead." }, { status: 409 });
  return { session, tenant, owner };
}
const answer = (request: Request, a: AccountRecord) =>
  NextResponse.json({ link: `${siteUrl(request)}/login`, phone: a.phone ?? "", email: a.email ?? "", password: readDefaultPassword(a) ?? "" }, { headers: { "Cache-Control": "no-store" } });

export async function GET(request: Request, ctx: Params) {
  const found = await find(request, ctx);
  return isResponse(found) ? found : answer(request, found.owner);
}

export async function PUT(request: Request, ctx: Params) {
  const found = await find(request, ctx);
  if (isResponse(found)) return found;
  const { session, tenant, owner } = found;
  const body = (await request.json().catch(() => ({}))) as { password?: unknown; email?: unknown };
  const password = typeof body.password === "string" ? body.password.trim() : "";
  if (password && (password.length < 8 || password.length > 100)) return NextResponse.json({ message: "The password must be at least 8 characters." }, { status: 400 });
  let email = owner.email;
  if (typeof body.email === "string") {
    email = body.email.trim().toLowerCase();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return NextResponse.json({ message: "That email does not look right." }, { status: 400 });
    if (!email && !owner.phone) return NextResponse.json({ message: "The client needs an email or a phone number to sign in." }, { status: 400 });
    const other = email ? findAccountByEmail(email) : null;
    if (other && other.id !== owner.id) return NextResponse.json({ message: "This email already has a HotspotPro account." }, { status: 409 });
  }
  // Saving only the email keeps the password that was already passed on.
  if (typeof body.password === "string" || !readDefaultPassword(owner)) setDefaultPassword({ ...owner, email }, password);
  else saveAccount({ ...owner, email });
  addAudit({ type: "installer-default-login", text: `Installer ${session.email} changed the default sign-in details of "${tenant.name}"`, tenantId: tenant.id, actor: session.email });
  return answer(request, listAccounts().find((a) => a.id === owner.id)!);
}
