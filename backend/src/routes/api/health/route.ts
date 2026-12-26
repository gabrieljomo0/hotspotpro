import { NextResponse } from "next/server";
import { TRIAL_DAYS } from "@/server/accessGate";
import { radiusCloudEnabled, radiusListenEnabled, radiusPorts, radiusPublicHost } from "@/server/radius";
import { SETUP_VERSION } from "@/server/routeros";
import { listTenants } from "@/server/store";
import { proxiedThroughWebsite } from "@/server/limit";
import { relayStatus, winboxRelayHost, winboxRelayEnabled } from "@/server/winboxRelay";

export async function GET(request: Request) {
  const on = radiusCloudEnabled();
  const ports = radiusPorts();
  const relayOn = winboxRelayEnabled();
  const relay = relayOn ? await relayStatus() : { ok: false, armed: false, routes: 0 };
  return NextResponse.json({
    ok: true,
    businesses: listTenants().length,
    trialDays: TRIAL_DAYS,
    setupVersion: SETUP_VERSION,
    radius: on ? "on" : "off",
    radiusListen: radiusListenEnabled() ? "on" : "off",
    radiusHost: on ? radiusPublicHost() || null : null,
    radiusAuthPort: ports.authPort,
    radiusAcctPort: ports.acctPort,
    winboxRelay: relayOn ? (relay.ok ? "on" : "starting") : "off",
    winboxRelayArmed: !!relay.armed,
    winboxRouters: relay.routes,
    winboxOpen: "open" in relay ? relay.open ?? 0 : 0,
    winboxLastPort: "lastPort" in relay ? relay.lastPort ?? null : null,
    winboxHost: relayOn ? winboxRelayHost() || null : null,
    time: new Date().toISOString(),
    // True when this request came through the website and was signed with the proxy secret (no values shown).
    viaWebsite: proxiedThroughWebsite(request),
  });
}
