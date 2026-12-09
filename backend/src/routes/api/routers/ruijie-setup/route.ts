import { NextResponse } from "next/server";
import { sessionFromRequest } from "@/server/auth";
import { portalOrigin, publicOrigin } from "@/server/provision";
import { radiusCloudEnabled, radiusPorts, radiusPublicHost, radiusSecret } from "@/server/radius";

// Admin: what to type into a Ruijie (Reyee EG) gateway's Third-party Authentication so its WiFi
// login page is HotspotPro's portal and vouchers are checked by HotspotPro RADIUS.
export async function GET(request: Request) {
  const session = sessionFromRequest(request);
  if (!session || session.role !== "admin") return NextResponse.json({ message: "Admin only." }, { status: 401 });
  const origin = publicOrigin(request);
  const portal = portalOrigin(origin);
  const ports = radiusPorts();
  const hosts = new Set<string>();
  for (const u of [portal, origin, process.env.HOTSPOTPRO_PUBLIC_URL ?? ""]) {
    try { const h = new URL(u).hostname; if (h && h !== "localhost") hosts.add(h); } catch { /* skip */ }
  }
  return NextResponse.json({
    portalUrl: `${portal}/portal`,
    allowList: [...hosts],
    radius: {
      enabled: radiusCloudEnabled(),
      host: radiusPublicHost(new URL(origin).hostname),
      authPort: ports.authPort,
      acctPort: ports.acctPort,
      secret: radiusSecret(),
    },
  }, { headers: { "Cache-Control": "no-store" } });
}
