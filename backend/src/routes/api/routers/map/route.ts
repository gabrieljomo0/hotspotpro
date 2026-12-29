import { routerLocked, ROUTER_UNPAID } from "@/server/accessGate";
import { NextResponse } from "next/server";
import { sessionFromRequest, type Session } from "@/server/auth";
import { featureOn } from "@/server/features";
import { isLoginGateway } from "@/server/cloudGateway";
import { doorReady } from "@/server/deviceDoor";
import { deviceKey, mapFeatureOn, mapOf, mappable, routerList, setPlace } from "@/server/networkMap";
import { deviceScript } from "@/server/networkMapScripts";
import { publicOrigin } from "@/server/provision";
import { staffConfigures, staffMayUseRouter, staffOf } from "@/server/staff";
import { isHandedOverClient } from "@/server/installerAccess";
import { currentTenantId, getTenant } from "@/server/store";

// The network map of one router (?ip=): its ports, what is on them, and who is on what.
// System users are held to their own routers in the adapter (staffQueryRouterBlock).
function signedIn(request: Request) {
  const session = sessionFromRequest(request);
  if (!session || session.role !== "admin") return NextResponse.json({ message: "Admin only." }, { status: 401 });
  if (!featureOn("network-map", currentTenantId(), session)) return NextResponse.json({ message: "The network map is not available yet." }, { status: 403 });
  return session;
}
/** The owner of a business that was set up for them looks at the map; changing it stays with their installer. */
const looksOnly = (session: Session) => !session.via && !session.sup && isHandedOverClient(getTenant(session.tid ?? ""));
function open(request: Request) {
  const session = signedIn(request);
  if (session instanceof Response) return session;
  const ip = (new URL(request.url).searchParams.get("ip") ?? "").slice(0, 200);
  const router = routerList().find((r) => r.ip === ip);
  if (!router) return NextResponse.json({ message: "That router was not found." }, { status: 404 });
  const staff = session.st ? staffOf(session) : null;
  const edit = !session.ro && !looksOnly(session) && (!session.st || (!!staff && staffConfigures(staff)));
  return { router, edit };
}

export async function GET(request: Request) {
  // Without ?ip=: every router this person works on, for the list.
  if (!new URL(request.url).searchParams.has("ip")) {
    const session = signedIn(request);
    if (session instanceof Response) return session;
    const staff = session.st ? staffOf(session) : null;
    const routers = routerList().filter((r) => mappable(r) && (!session.st || (!!staff && staffMayUseRouter(staff, r.ip!))));
    const edit = !session.ro && !looksOnly(session) && (!session.st || (!!staff && staffConfigures(staff)));
    return NextResponse.json({ routers: routers.slice(0, 300).map((r) => ({ ip: r.ip, name: r.name ?? r.ip, map: { ...mapOf(r), edit, collecting: mapFeatureOn(), deviceScript: null } })) }, { headers: { "Cache-Control": "no-store" } });
  }
  const o = open(request);
  if (o instanceof Response) return o;
  const token = o.router.provisioningToken;
  return NextResponse.json(
    { ...mapOf(o.router), edit: o.edit, pages: o.edit && doorReady() && !isLoginGateway(o.router), collecting: mapFeatureOn(), deviceScript: o.edit && token ? deviceScript(publicOrigin(request), deviceKey(token)) : null },
    { headers: { "Cache-Control": "no-store" } },
  );
}

// {mac, name?, kind?, under?, hidden?, alert?}
export async function POST(request: Request) {
  const o = open(request);
  if (o instanceof Response) return o;
  if (!o.edit) return NextResponse.json({ message: "Your role cannot change the network map." }, { status: 403 });
  if (routerLocked(o.router.ip)) return NextResponse.json({ message: ROUTER_UNPAID, unpaid: true }, { status: 402 });
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const why = setPlace(o.router, body.mac, body);
  if (why) return NextResponse.json({ message: why }, { status: 400 });
  return NextResponse.json({ ok: true });
}
