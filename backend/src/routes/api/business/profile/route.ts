import { NextResponse } from "next/server";
import { sessionFromRequest } from "@/server/auth";
import { REGIONS } from "@/server/region";
import { addAudit, findAccountByEmail, getState, getTenant, listAccounts, renameTenant, saveAccount, setState } from "@/server/store";
import type { Session } from "@/server/auth";

/** Whose account the business details belong to: the owner, also when their installer is filling them in. */
function ownerId(session: Session) {
  return session.via === "installer" ? (getTenant(session.tid ?? "")?.ownerAccountId ?? "") : session.sub;
}

type Profile = { businessName: string; country: string; location: string; email: string; completedAt: string | null };

function current(sub: string): Profile {
  const branding = (getState("branding")?.value ?? {}) as { businessName?: string; address?: string };
  const region = (getState("region")?.value ?? {}) as { country?: string };
  const saved = (getState("businessProfile")?.value ?? {}) as { completedAt?: string; location?: string };
  const account = listAccounts().find((a) => a.id === sub);
  const routers = getState("routers")?.value;
  const hasRouters = Array.isArray(routers) && routers.length > 0;
  return {
    businessName: branding.businessName ?? account?.businessName ?? "",
    country: region.country ?? "",
    location: saved.location ?? branding.address ?? "",
    email: account?.email ?? "",
    // Businesses that already run routers are not stopped.
    completedAt: saved.completedAt ?? (hasRouters ? "existing" : null),
  };
}

// The owner's business details, asked for once before the first router is added.
export async function GET(request: Request) {
  const session = sessionFromRequest(request);
  if (!session || session.role !== "admin") return NextResponse.json({ message: "Admin only." }, { status: 401 });
  return NextResponse.json(current(ownerId(session)), { headers: { "Cache-Control": "no-store" } });
}

//   PUT { businessName, country, location, email? }
export async function PUT(request: Request) {
  const session = sessionFromRequest(request);
  if (!session || session.role !== "admin") return NextResponse.json({ message: "Admin only." }, { status: 401 });
  const body = (await request.json().catch(() => ({}))) as Partial<Profile>;
  const businessName = String(body.businessName ?? "").replace(/[<>]/g, "").trim().slice(0, 60);
  const country = String(body.country ?? "").trim();
  const location = String(body.location ?? "").replace(/[<>]/g, "").trim().slice(0, 120);
  const email = String(body.email ?? "").trim().toLowerCase();
  if (businessName.length < 2) return NextResponse.json({ message: "Enter your business name." }, { status: 400 });
  if (!REGIONS.some((r) => r.country === country)) return NextResponse.json({ message: "Choose your country." }, { status: 400 });
  if (location.length < 2) return NextResponse.json({ message: "Enter your town or area." }, { status: 400 });
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return NextResponse.json({ message: "That email does not look right." }, { status: 400 });

  const owner = ownerId(session);
  const account = listAccounts().find((a) => a.id === owner);
  if (email && account && email !== account.email) {
    const other = findAccountByEmail(email);
    if (other && other.id !== account.id) return NextResponse.json({ message: "That email is already used by another account." }, { status: 409 });
    saveAccount({ ...account, email });
  }
  if (account) saveAccount({ ...(listAccounts().find((a) => a.id === owner) ?? account), businessName });
  const branding = (getState("branding")?.value ?? {}) as Record<string, unknown>;
  setState("branding", { ...branding, businessName, address: location }, `admin:${session.sub}`);
  // Keep the region and city from Settings → General; only the country is set here.
  const region = (getState("region")?.value ?? {}) as Record<string, unknown>;
  setState("region", { ...region, country }, `admin:${session.sub}`);
  setState("businessProfile", { completedAt: new Date().toISOString(), location }, `admin:${session.sub}`);
  if (session.tid) renameTenant(session.tid, businessName);
  addAudit({ type: "business-profile", text: `${session.email} completed the business profile (${businessName}, ${country})`, actor: session.email });
  return NextResponse.json(current(owner));
}
