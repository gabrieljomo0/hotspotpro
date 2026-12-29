import { NextResponse } from "next/server";
import { sessionFromRequest } from "@/server/auth";
import { myInstallerApp } from "@/server/certifiedInstallers";
import { featureOn } from "@/server/features";
import { deleteInvoice, invoiceBook, saveInvoice, saveInvoiceProfile } from "@/server/ownInvoices";
import { region } from "@/server/region";
import { staffOf, staffPerms } from "@/server/staff";
import { currentTenantId, getTenant, listAccounts } from "@/server/store";

// Invoices this business makes for its own customers. GET: its details and invoices.
// PUT { ...details }, POST { ...invoice, id? }, DELETE ?id=

function who(request: Request) {
  const session = sessionFromRequest(request);
  if (!session || session.role !== "admin" || !currentTenantId()) return null;
  if (session.st) {
    const staff = staffOf(session);
    if (!staff || !staffPerms(staff).money) return null;
  }
  return featureOn("invoices", currentTenantId(), session) ? session : null;
}
const no = () => NextResponse.json({ message: "Not available for your account." }, { status: 403 });

export async function GET(request: Request) {
  const session = who(request);
  if (!session) return no();
  const { profile, list } = invoiceBook();
  let start = null;
  if (!profile) {
    // What we already know about them, to check instead of typing.
    const tenant = getTenant(currentTenantId()!);
    const me = listAccounts().find((a) => a.id === tenant?.ownerAccountId);
    const app = me ? myInstallerApp(me.id) : null;
    start = { business: app?.business || tenant?.name || "", name: app?.name || me?.name || "", phones: [app?.phone || me?.phone || ""], email: app?.email || me?.email || "", address: [app?.town, app?.region].filter(Boolean).join(", "), logo: "", payTo: "", currency: region().currency };
  }
  return NextResponse.json({ profile, start, invoices: list, dialCode: region().dialCode }, { headers: { "Cache-Control": "no-store" } });
}

export async function PUT(request: Request) {
  const session = who(request);
  if (!session || session.ro) return no();
  const result = saveInvoiceProfile((await request.json().catch(() => ({}))) as Record<string, unknown>, `admin:${session.sub}`);
  if ("error" in result) return NextResponse.json({ message: result.error }, { status: 400 });
  return NextResponse.json({ profile: invoiceBook().profile });
}

export async function POST(request: Request) {
  const session = who(request);
  if (!session || session.ro) return no();
  const result = saveInvoice((await request.json().catch(() => ({}))) as Record<string, unknown>, `admin:${session.sub}`);
  if ("error" in result) return NextResponse.json({ message: result.error }, { status: 400 });
  return NextResponse.json(result);
}

export async function DELETE(request: Request) {
  const session = who(request);
  if (!session || session.ro) return no();
  if (!deleteInvoice(new URL(request.url).searchParams.get("id") ?? "", `admin:${session.sub}`)) return NextResponse.json({ message: "That invoice no longer exists." }, { status: 404 });
  return NextResponse.json({ success: true });
}
