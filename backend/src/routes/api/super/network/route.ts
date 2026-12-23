import { NextResponse } from "next/server";
import { mapOf, platformNetwork, routerList } from "@/server/networkMap";
import { getTenant, withTenant } from "@/server/store";
import { isDenied, requireSuper } from "@/server/superGuard";

// Super admin: every business's routers with what is on and off (no query), or the map of one router
// (?tenant=&ip=), to look at only.
export async function GET(request: Request) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  const q = new URL(request.url).searchParams;
  const id = q.get("tenant");
  if (!id) return NextResponse.json({ routers: platformNetwork() }, { headers: { "Cache-Control": "no-store" } });
  const tenant = getTenant(id);
  const found = tenant && withTenant(id, () => {
    const router = routerList().find((r) => r.ip === q.get("ip"));
    return router ? { name: router.name ?? router.ip, map: { ...mapOf(router), edit: false, collecting: true, deviceScript: null } } : null;
  });
  if (!found) return NextResponse.json({ message: "That router was not found." }, { status: 404 });
  return NextResponse.json({ business: tenant.name, ...found }, { headers: { "Cache-Control": "no-store" } });
}
