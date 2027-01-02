import { NextResponse } from "next/server";
import { sessionFromRequest } from "@/server/auth";
import { welcomeAccount } from "@/server/groupInvites";
import { onDefaultLogin } from "@/server/defaultLogin";
import { moneyLocked } from "@/server/moneyCode";
import { phoneFrom } from "@/server/openAccount";
import { REGIONS } from "@/server/region";
import { addAudit, currentTenantId, findAccountByEmail, findAccountByPhone, getState, getTenant, listAccounts, renameTenant, saveAccount, setState } from "@/server/store";
import type { Session } from "@/server/auth";

/** Whose account the business details belong to: the owner, also when their installer or the super admin is inside. A system user never changes it. */
function ownerId(session: Session) {
  return session.st ? "" : (getTenant(currentTenantId() ?? "")?.ownerAccountId ?? session.sub);
}

type Profile = { name: string; businessName: string; country: string; location: string; email: string; phone: string; completedAt: string | null };

function current(sub: string): Profile {
  const branding = (getState("branding")?.value ?? {}) as { businessName?: string; address?: string };
  const region = (getState("region")?.value ?? {}) as { country?: string };
  const saved = (getState("businessProfile")?.value ?? {}) as { completedAt?: string; location?: string; needed?: boolean };
  const account = listAccounts().find((a) => a.id === sub);
  const tenant = getTenant(currentTenantId() ?? "");
  const routers = getState("routers")?.value;
  const hasRouters = Array.isArray(routers) && routers.length > 0;
  return {
    name: account?.name ?? "",
    // A client whose installer already named the business finds that name filled in.
    businessName: (tenant?.installerId && (!branding.businessName || branding.businessName === "HotspotPro") ? tenant.name : branding.businessName) ?? account?.businessName ?? "",
    country: region.country ?? "",
    location: saved.location ?? branding.address ?? "",
    email: account?.email ?? "",
    phone: account?.phone ?? "",
    // Businesses that ran routers before these details were asked for are not stopped, and system users never are.
    completedAt: saved.completedAt ?? (!sub ? "staff" : !saved.needed && hasRouters ? "existing" : null),
  };
}

// The owner's business details, asked for once, when they open their account.
export async function GET(request: Request) {
  const session = sessionFromRequest(request);
  if (!session || session.role !== "admin") return NextResponse.json({ message: "Admin only." }, { status: 401 });
  return NextResponse.json(current(ownerId(session)), { headers: { "Cache-Control": "no-store" } });
}

//   PUT { businessName, country, location, name?, email?, phone? }
export async function PUT(request: Request) {
  const session = sessionFromRequest(request);
  if (!session || session.role !== "admin") return NextResponse.json({ message: "Admin only." }, { status: 401 });
  const body = (await request.json().catch(() => ({}))) as Partial<Profile>;
  // The owner's name, email and phone are how they sign in and get a new password: never an installer's to change.
  if (session.via && !session.sup) { delete body.email; delete body.phone; delete body.name; }
  // On the default password the email changes together with the password, so nobody leaves their own behind.
  if (onDefaultLogin(session)) { delete body.email; delete body.phone; }
  // The code goes to the phone on the account, so it is not theirs to fill in before that.
  if (!session.sup && moneyLocked(session.tid)) delete body.phone;
  const businessName = String(body.businessName ?? "").replace(/[<>]/g, "").trim().slice(0, 60);
  const country = String(body.country ?? "").trim();
  const location = String(body.location ?? "").replace(/[<>]/g, "").trim().slice(0, 120);
  const email = String(body.email ?? "").trim().toLowerCase();
  const name = String(body.name ?? "").replace(/[<>]/g, "").trim().slice(0, 60);
  if (businessName.length < 2) return NextResponse.json({ message: "Enter your business name." }, { status: 400 });
  if (!REGIONS.some((r) => r.country === country)) return NextResponse.json({ message: "Choose your country." }, { status: 400 });
  if (location.length < 2) return NextResponse.json({ message: "Enter your town or area." }, { status: 400 });
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return NextResponse.json({ message: "That email does not look right." }, { status: 400 });

  const owner = ownerId(session);
  const account = listAccounts().find((a) => a.id === owner);
  const phone = body.phone ? phoneFrom(String(body.phone), REGIONS.find((r) => r.country === country)) : "";
  if (body.phone && !phone) return NextResponse.json({ message: "That phone number looks too short." }, { status: 400 });
  const phoneOwner = phone ? findAccountByPhone(phone) : null;
  if (phoneOwner && account && phoneOwner.id !== account.id) return NextResponse.json({ message: "That phone number is already used by another account." }, { status: 409 });
  if (email && account && email !== account.email) {
    const other = findAccountByEmail(email);
    if (other && other.id !== account.id) return NextResponse.json({ message: "That email is already used by another account." }, { status: 409 });
    saveAccount({ ...account, email });
  }
  if (account) saveAccount({ ...(listAccounts().find((a) => a.id === owner) ?? account), businessName, ...(name ? { name } : {}), ...(phone && !account.phone ? { phone, whatsapp: account.whatsapp || phone } : {}) });
  // They signed up with an email only: the welcome text goes out now that there is a number.
  if (account && phone && !account.phone && account.role !== "superadmin") void welcomeAccount("owner", { phone, email: "", name: name || account.name || "", business: businessName }).catch(() => undefined);
  const branding = (getState("branding")?.value ?? {}) as Record<string, unknown>;
  setState("branding", { ...branding, businessName, address: location }, `admin:${session.sub}`);
  // Keep the region and city from Settings → General; only the country is set here.
  const region = (getState("region")?.value ?? {}) as Record<string, unknown>;
  setState("region", { ...region, country }, `admin:${session.sub}`);
  setState("businessProfile", { completedAt: new Date().toISOString(), location }, `admin:${session.sub}`);
  renameTenant(currentTenantId() ?? session.tid ?? "", businessName);
  addAudit({ type: "business-profile", text: `${session.email} completed the business profile (${businessName}, ${country})`, actor: session.email });
  return NextResponse.json(current(owner));
}
