import { clientIp, limited } from "@/server/limit";
import { mapFeatureOn, recordDevice, routerForDeviceKey } from "@/server/networkMap";
import { withTenant } from "@/server/store";

// A MikroTik access point or point-to-point link says who is on it. The key is made from its router's
// setup link but cannot be used for anything else.
export async function POST(request: Request, { params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  if (!/^[0-9a-f]{40}$/.test(key) || limited(`mapkey:${clientIp(request)}`, 600, 60_000)) return new Response("", { status: 404 });
  const found = routerForDeviceKey(key);
  if (!found) return new Response("", { status: 404 });
  const body = (await request.text().catch(() => "")).slice(0, 60_000);
  const ok = withTenant(found.tenantId, () => mapFeatureOn() && recordDevice(found.token, body));
  return new Response(ok ? "ok\n" : "", { status: ok ? 200 : 404, headers: { "Content-Type": "text/plain" } });
}
