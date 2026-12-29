import { NextResponse } from "next/server";
import { sessionFromRequest } from "@/server/auth";
import { featureOn } from "@/server/features";
import { acceptPlatformAds, MAX_ADS, portalAds, savePortalAds } from "@/server/portalAds";
import { staffOf, staffPerms } from "@/server/staff";
import { addAudit, currentTenantId, getState } from "@/server/store";

// Settings → Adverts. GET: this business's adverts and whether HotspotPro's may show.
// PUT { ads: [...] } or { platform: true | false }.

function who(request: Request) {
  const session = sessionFromRequest(request);
  if (!session || session.role !== "admin" || !currentTenantId()) return null;
  if (session.st) {
    const staff = staffOf(session);
    if (!staff || !staffPerms(staff).settings) return null;
  }
  return featureOn("portal-ads", currentTenantId(), session) ? session : null;
}
/** Only the owner says yes to somebody else's adverts: not their installer, a system user, or the super admin looking in. */
const mayAccept = (s: NonNullable<ReturnType<typeof who>>) => !s.via && !s.st && !(s.sup && s.tid !== currentTenantId());

function view(session: NonNullable<ReturnType<typeof who>>) {
  const { ads, platform } = portalAds();
  const routers = getState("routers")?.value;
  return {
    ads, platform: !!platform, mayAccept: mayAccept(session), max: MAX_ADS,
    routers: (Array.isArray(routers) ? (routers as { ip: string; name?: string }[]) : []).map((r) => ({ ip: r.ip, name: r.name ?? r.ip })),
  };
}

export async function GET(request: Request) {
  const session = who(request);
  if (!session) return NextResponse.json({ message: "Not available for your account." }, { status: 403 });
  return NextResponse.json(view(session), { headers: { "Cache-Control": "no-store" } });
}

export async function PUT(request: Request) {
  const session = who(request);
  if (!session || session.ro) return NextResponse.json({ message: "Not available for your account." }, { status: 403 });
  const body = (await request.json().catch(() => ({}))) as { ads?: unknown; platform?: unknown };
  if (typeof body.platform === "boolean") {
    if (!mayAccept(session)) return NextResponse.json({ message: "Only the business owner can accept HotspotPro adverts." }, { status: 403 });
    acceptPlatformAds(body.platform, session.email);
    addAudit({ type: "portal-ads", text: `${body.platform ? "Accepted" : "Stopped"} HotspotPro adverts on the captive portal`, tenantId: currentTenantId(), actor: session.email });
    return NextResponse.json(view(session));
  }
  const result = savePortalAds(body.ads, `admin:${session.sub}`);
  if ("error" in result) return NextResponse.json({ message: result.error }, { status: 400 });
  addAudit({ type: "portal-ads", text: "Changed the adverts on the captive portal", tenantId: currentTenantId(), actor: session.email });
  return NextResponse.json(view(session));
}
