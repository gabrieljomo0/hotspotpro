import { NextResponse } from "next/server";
import { routerLocked, ROUTER_UNPAID } from "@/server/accessGate";
import { sessionFromRequest } from "@/server/auth";
import { isLoginGateway } from "@/server/cloudGateway";
import { doorReady, openDevice } from "@/server/deviceDoor";
import { featuresFor } from "@/server/features";
import { routerList } from "@/server/networkMap";
import { mayUse } from "@/server/pricing";
import { staffConfigures, staffOf } from "@/server/staff";
import { currentTenantId } from "@/server/store";

// Open the settings page of a device on the map: POST ?ip=<router> {mac}. The page asks again until it is ready.
// System users are held to their own routers in the adapter (staffQueryRouterBlock).
export async function POST(request: Request) {
  const no = (status: number, message: string, more = {}) => NextResponse.json({ message, ...more }, { status });
  const session = sessionFromRequest(request);
  if (!session || session.role !== "admin") return no(401, "Admin only.");
  if (!session.sup && !featuresFor(currentTenantId()).includes("device-page")) return no(403, "This is not available yet.");
  const staff = session.st ? staffOf(session) : null;
  if (session.ro || (session.st && !(staff && staffConfigures(staff)))) return no(403, "Your role cannot open device pages.");
  const ip = (new URL(request.url).searchParams.get("ip") ?? "").slice(0, 200);
  const router = routerList().find((r) => r.ip === ip);
  if (!router?.provisioningToken) return no(404, "That router was not found.");
  if (isLoginGateway(router)) return no(400, "This works for devices behind a MikroTik only.");
  if (routerLocked(ip)) return no(402, ROUTER_UNPAID, { unpaid: true });
  if (!mayUse(currentTenantId(), "remote")) return no(402, "Remote access is a one-time extra. Buy it under Payment, Plans.", { extra: "remote" });
  if (!doorReady()) return no(503, "Opening device pages is not set up on this server yet.");
  const body = (await request.json().catch(() => ({}))) as { mac?: unknown };
  return NextResponse.json(openDevice(router, String(body.mac ?? "").toUpperCase().slice(0, 40), session.email), { headers: { "Cache-Control": "no-store" } });
}
