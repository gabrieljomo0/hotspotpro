import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { createAccountWithBusiness } from "@/server/auth";
import { cleanClientOff } from "@/server/installerAccess";
import { clientsOf, clientSummary, isResponse, requireInstaller } from "@/server/installers";
import { addAudit, findAccountByEmail, findAccountByPhone, getTenant, listAccounts, saveAccount, updateTenant } from "@/server/store";

// An installer's clients: the businesses they built (GET), and starting a new one (POST).

export async function GET(request: Request) {
  const session = requireInstaller(request);
  if (isResponse(session)) return session;
  const me = listAccounts().find((a) => a.id === session.sub);
  return NextResponse.json(
    { installer: { id: session.sub, name: me?.name ?? "", phone: me?.phone ?? "", email: me?.email ?? "" }, clients: clientsOf(session.sub) },
    { headers: { "Cache-Control": "no-store" } },
  );
}

//   POST { clientName, clientPhone, businessName, clientEmail?, off? }
export async function POST(request: Request) {
  const session = requireInstaller(request);
  if (isResponse(session)) return session;
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const clientName = String(body.clientName ?? "").replace(/[<>]/g, "").trim().slice(0, 60);
  const businessName = String(body.businessName ?? "").replace(/[<>]/g, "").trim().slice(0, 60);
  const phone = String(body.clientPhone ?? "").replace(/[^0-9+]/g, "").slice(0, 16);
  const email = String(body.clientEmail ?? "").trim().toLowerCase();
  if (clientName.length < 2) return NextResponse.json({ message: "Enter the client's full name." }, { status: 400 });
  if (businessName.length < 2) return NextResponse.json({ message: "Enter the client's business name." }, { status: 400 });
  if (phone.replace(/[^0-9]/g, "").length < 9) return NextResponse.json({ message: "Enter the client's phone number." }, { status: 400 });
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return NextResponse.json({ message: "That email does not look right." }, { status: 400 });
  if (findAccountByPhone(phone)) return NextResponse.json({ message: "This phone number already has a HotspotPro account." }, { status: 409 });
  if (email && findAccountByEmail(email)) return NextResponse.json({ message: "This email already has a HotspotPro account." }, { status: 409 });

  // The owner's account gets a password nobody knows; they choose their own from the link sent at handover.
  const owner = createAccountWithBusiness({
    email,
    phone,
    password: crypto.randomBytes(24).toString("hex"),
    name: clientName,
    businessName,
    role: "admin",
  });
  saveAccount({ ...owner, passwordPending: true });
  updateTenant(owner.tenantId, { installerId: session.sub, handover: "setup", support: null, clientOff: cleanClientOff(body.off) ?? [] });
  addAudit({
    type: "installer-client-created",
    text: `Installer ${session.email} started setting up "${businessName}" for ${clientName}`,
    tenantId: owner.tenantId,
    actor: session.email,
  });
  const tenant = getTenant(owner.tenantId)!;
  return NextResponse.json({ client: clientSummary(tenant) });
}
