import { NextResponse } from "next/server";
import { sessionFromRequest } from "@/server/auth";
import { devicesNow, routerList } from "@/server/networkMap";
import { currentTenantId } from "@/server/store";
import { devicesSeen } from "@/server/wifiSignal";

// The devices of one router (?ip=) for IP Binding: on its network now, and those seen in the last 30 days that
// are not. System users are held to their own routers in the adapter (staffQueryRouterBlock).
export async function GET(request: Request) {
  const session = sessionFromRequest(request);
  if (!session || session.role !== "admin") return NextResponse.json({ message: "Admin only." }, { status: 401 });
  const ip = (new URL(request.url).searchParams.get("ip") ?? "").slice(0, 200);
  const router = routerList().find((r) => r.ip === ip);
  if (!router) return NextResponse.json({ message: "That router was not found." }, { status: 404 });
  const now = Date.now();
  const on = new Map(devicesNow(router.provisioningToken, now).map((d) => [d.mac, d]));
  const seen = await devicesSeen(currentTenantId() ?? "", ip, now).catch(() => []);
  const known = new Set(seen.map((d) => d.mac));
  const devices = [
    ...seen.map((d) => { const o = on.get(d.mac); return { ...d, name: o?.host || d.name, ip: o?.ip || d.ip, user: o?.user ?? "", on: !!o, last: o ? now : d.last }; }),
    ...[...on.values()].filter((d) => !known.has(d.mac)).map((d) => ({ mac: d.mac, ip: d.ip, name: d.host, user: d.user, last: now, on: true })),
  ].sort((a, b) => Number(b.on) - Number(a.on) || b.last - a.last || a.mac.localeCompare(b.mac));
  return NextResponse.json({ devices: devices.slice(0, 1000) }, { headers: { "Cache-Control": "no-store" } });
}
