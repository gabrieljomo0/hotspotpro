import { NextResponse } from "next/server";
import { sessionFromRequest } from "@/server/auth";
import { routerLocked, ROUTER_UNPAID } from "@/server/accessGate";
import { mayUse } from "@/server/pricing";
import { currentTenantId, getState } from "@/server/store";
import { syncWinboxRelay, winboxRelayAddress, winboxRelayEnabled } from "@/server/winboxRelay";

/** Admin: open this router's own remote WinBox address (its tunnel file must have arrived). */
export async function POST(request: Request) {
  const session = sessionFromRequest(request);
  if (!session || session.role !== "admin") return NextResponse.json({ message: "Admin only." }, { status: 401 });
  if (!mayUse(currentTenantId(), "remote")) {
    return NextResponse.json({ ok: false, message: "Remote access is a one-time extra. Buy it under Payment, Plans.", extra: "remote" }, { status: 402 });
  }
  if (!winboxRelayEnabled()) {
    return NextResponse.json({ ok: false, message: "WinBox relay is off on this server." }, { status: 503 });
  }
  const body = (await request.json().catch(() => null)) as { ip?: string } | null;
  const ip = (body?.ip || "").trim();
  if (!ip) return NextResponse.json({ message: "Router ip required." }, { status: 400 });

  if (routerLocked(ip)) return NextResponse.json({ ok: false, message: ROUTER_UNPAID, unpaid: true }, { status: 402 });

  const value = getState("routers")?.value;
  if (!Array.isArray(value)) return NextResponse.json({ message: "No routers." }, { status: 404 });
  const row = (value as {
    ip?: string;
    provisioningToken?: string;
    wireguardConfig?: string | null;
    remoteAccessHold?: boolean;
    name?: string;
  }[]).find((r) => r && r.ip === ip);
  if (!row?.provisioningToken) return NextResponse.json({ message: "Router not found." }, { status: 404 });
  if (row.remoteAccessHold === true) {
    return NextResponse.json({ ok: false, message: "Remote access is off for this router." }, { status: 400 });
  }
  if (typeof row.wireguardConfig !== "string" || !row.wireguardConfig.includes("[Interface]")) {
    return NextResponse.json({
      ok: false,
      waiting: true,
      message: "Waiting for the router to publish its tunnel (keep it online, then try again).",
    });
  }

  const armed = await syncWinboxRelay();
  const address = winboxRelayAddress(row.provisioningToken);
  if (!armed || !address) {
    return NextResponse.json({
      ok: false,
      message: "Could not arm the cloud WinBox relay. Check that the API host has the relay running.",
    }, { status: 503 });
  }
  return NextResponse.json({
    ok: true,
    address,
    router: row.name || ip,
  });
}
