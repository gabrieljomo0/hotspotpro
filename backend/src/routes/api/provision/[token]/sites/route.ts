import { routerByToken } from "@/server/control";
import { loginDnsFromName } from "@/server/routeros";
import { clientIp } from "@/server/limit";
import { recordRouterReport, siteTrackingEnabled } from "@/server/siteUsage";
import { currentTenantId } from "@/server/store";

const TOKEN = /^[A-Za-z0-9_-]{8,128}$/;

// The router's minute report for "sites visited" (from the hotspotpro-sites scheduler):
//   u=<voucher>|<device address>|<MAC>;...&d=<name>=<address or CNAME>;...
// It says who is online at which address and what names the router looked up, so the traffic flows it
// sends separately can be credited to the right voucher and site.
export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!TOKEN.test(token) || !siteTrackingEnabled()) return new Response("", { status: 404 });
  const router = routerByToken(token);
  const tenantId = currentTenantId();
  if (!router || !tenantId) return new Response("", { status: 404 });
  const body = (await request.text().catch(() => "")).slice(0, 64_000);
  const result = recordRouterReport({ tenantId, token, routerName: router.name, source: clientIp(request), body, loginName: loginDnsFromName(router.name, router.dnsName) });
  return new Response(`ok ${result.clients} ${result.names}\n`, { headers: { "Content-Type": "text/plain" } });
}
