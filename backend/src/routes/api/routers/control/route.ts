import { NextResponse } from "next/server";
import { sessionFromRequest } from "@/server/auth";
import { staffMayUseRouter, staffOf } from "@/server/staff";
import { allControlStatus, controlStatus, syncRouterPresenceFromBeats } from "@/server/control";

// Admin: is this router disconnected, is it still in contact (it asks the server every 30 seconds),
// and when did it last go quiet and come back? With ?ip= for one router; without it, every router.
// The lists and the router page poll this.
export async function GET(request: Request) {
  const session = sessionFromRequest(request);
  if (!session || session.role !== "admin") return NextResponse.json({ message: "Admin only." }, { status: 401 });
  const ip = (new URL(request.url).searchParams.get("ip") ?? "").slice(0, 200);
  // Flip Online → Offline on the saved router when check-ins stop.
  syncRouterPresenceFromBeats();
  if (!ip) {
    // A system user sees the status of their own routers only.
    const staff = session.st ? staffOf(session) : null;
    const all = allControlStatus();
    const routers = staff ? Object.fromEntries(Object.entries(all).filter(([routerIp]) => staffMayUseRouter(staff, routerIp))) : all;
    return NextResponse.json({ routers }, { headers: { "Cache-Control": "no-store" } });
  }
  const status = ip ? controlStatus(ip) : null;
  if (!status) return NextResponse.json({ message: "Router not found on the server yet." }, { status: 404 });
  return NextResponse.json(status, { headers: { "Cache-Control": "no-store" } });
}
