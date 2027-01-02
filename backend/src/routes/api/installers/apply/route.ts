import { NextResponse } from "next/server";
import { sessionFromRequest } from "@/server/auth";
import { listAccounts } from "@/server/store";
import { clientIp, limited } from "@/server/limit";
import { welcomeAccount } from "@/server/groupInvites";
import { toInternational } from "@/server/sms";
import { applyAsInstaller, GHANA_REGIONS, INSTALLER_BRANDS, myInstallerApp } from "@/server/certifiedInstallers";

// Signed-in account owners apply to be listed as a certified installer (Client Sites → Certified installer).
// GET: their application (if any), what the form needs, and their name/phone/email to prefill.
// POST { name, business?, phone, email?, region, town?, brands[], experience? }.
function owner(request: Request) {
  const session = sessionFromRequest(request);
  if (!session || session.role !== "admin" || session.st || session.via === "installer") return null;
  return session;
}

export async function GET(request: Request) {
  const session = owner(request);
  if (!session) return NextResponse.json({ message: "Sign in to your HotspotPro account first." }, { status: 401 });
  const account = listAccounts().find((a) => a.id === session.sub);
  const app = myInstallerApp(session.sub);
  return NextResponse.json({
    application: app ? { status: app.status, createdAt: app.createdAt, region: app.region, brands: app.brands } : null,
    regions: GHANA_REGIONS,
    brands: INSTALLER_BRANDS,
    prefill: { name: account?.name ?? "", business: account?.businessName ?? "", phone: account?.phone || account?.whatsapp || "", email: account?.email ?? "" },
  }, { headers: { "cache-control": "no-store" } });
}

export async function POST(request: Request) {
  const session = owner(request);
  if (!session) return NextResponse.json({ message: "Sign in to your HotspotPro account first." }, { status: 401 });
  if (limited(`installer-apply|${session.sub}|${clientIp(request)}`, 5, 10 * 60 * 1000)) {
    return NextResponse.json({ message: "Too many tries. Wait a few minutes." }, { status: 429 });
  }
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const result = applyAsInstaller(session.sub, body);
  if ("error" in result) return NextResponse.json({ message: result.error }, { status: 400 });
  const mine = myInstallerApp(session.sub);
  // Inside their business, so a number without a country code gets their own country's.
  if (mine) void welcomeAccount("applicant", { phone: `+${toInternational(mine.phone)}`, email: mine.email ?? "", name: mine.name, business: mine.business ?? "" }).catch(() => undefined);
  return NextResponse.json(result);
}
