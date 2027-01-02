import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

// Runs before every protected page. It asks the backend who the signed-in person is
// (the backend owns the login cookie and the secret that signs it):
//   /super-admin/*           -> the platform super admin only
//   /dashboards/*            -> admin only (a business owner, or the super admin)
//   /agent-portal/<id>       -> admin, or that agent (signed in as them)
// Anyone else is sent to /login (remembering where they were headed).
const BACKEND = (process.env.HOTSPOTPRO_BACKEND_URL || "http://127.0.0.1:4000").replace(/\/+$/, "");

/** An opened device (backend/src/server/deviceDoor.ts) has an address of its own: https://<id>.devices.<our domain>. */
const DEVICE_HOST = /^([a-z0-9]{1,40})\.devices\.[a-z0-9.-]+$/;
const deviceId = (host: string | null | undefined) => (host ?? "").toLowerCase().replace(/:\d+$/, "").match(DEVICE_HOST)?.[1];

type Me = { authenticated?: boolean; role?: "admin" | "agent"; id?: string; super?: boolean; suspended?: boolean };

type Check = { me: Me | null; reason: "no-cookie" | "backend-down" | "rejected" | "idle" | null };

async function whoAmI(request: NextRequest): Promise<Check> {
  const cookie = request.headers.get("cookie");
  if (!cookie || !cookie.includes("hotspotpro_session")) return { me: null, reason: "no-cookie" };
  try {
    const headers = new Headers({ cookie });
    signVisitor(request, headers);
    const response = await fetch(`${BACKEND}/api/auth/me`, { headers, cache: "no-store", signal: AbortSignal.timeout(4000) });
    if (!response.ok) {
      const body = (await response.json().catch(() => null)) as { reason?: string } | null;
      return { me: null, reason: body?.reason === "idle" ? "idle" : "rejected" };
    }
    return { me: (await response.json()) as Me, reason: null };
  } catch {
    return { me: null, reason: "backend-down" }; // backend not running; the login page explains
  }
}

/** Tells the backend who is asking, signed, so its limits count people and not this website. */
function signVisitor(request: NextRequest, headers: Headers) {
  const secret = process.env.HOTSPOTPRO_PROXY_SECRET;
  if (!secret) return;
  const ip = request.headers.get("x-real-ip") || request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "";
  headers.set("x-hp-proxy", secret);
  if (ip) headers.set("x-hp-client-ip", ip);
}

/**
 * Calls to the API pass through here on their way to the backend. The visitor's real address (set by the
 * hosting platform, not by the visitor) is added and signed with HOTSPOTPRO_PROXY_SECRET, so the backend's
 * rate limits count real people; anything a visitor sends in those headers is thrown away first.
 */
function signApiRequest(request: NextRequest) {
  // A device's own page is somebody else's software on an address next to ours: it may not act as the person signed in here.
  const origin = request.headers.get("origin");
  if (origin && origin !== "null" && deviceId(URL.canParse(origin) ? new URL(origin).hostname : "")) return NextResponse.json({ message: "Not allowed from here." }, { status: 403 });
  if (origin === "null" && request.method !== "GET" && request.headers.get("cookie")?.includes("hotspotpro_session")) return NextResponse.json({ message: "Not allowed from here." }, { status: 403 });
  // Another website may not make a signed-in person's browser change anything here.
  if (origin && !["GET", "HEAD", "OPTIONS"].includes(request.method) && request.headers.get("cookie")?.includes("hotspotpro_session")) {
    const from = URL.canParse(origin) ? new URL(origin).host : "";
    if (from !== (request.headers.get("host") ?? "").toLowerCase()) return NextResponse.json({ message: "Not allowed from here." }, { status: 403 });
  }
  const headers = new Headers(request.headers);
  headers.delete("x-hp-proxy");
  headers.delete("x-hp-client-ip");
  signVisitor(request, headers);
  return NextResponse.next({ request: { headers } });
}

export async function proxy(request: NextRequest) {
  const device = deviceId(request.headers.get("host"));
  if (device) {
    const at = request.url.indexOf("/", request.url.indexOf("//") + 2);
    return NextResponse.rewrite(new URL(`${BACKEND}/door/${device}${at < 0 ? "/" : request.url.slice(at)}`));
  }
  if (request.nextUrl.pathname.startsWith("/api/") || request.nextUrl.pathname.startsWith("/webhooks/")) return signApiRequest(request);
  const { me, reason } = await whoAmI(request);
  const path = request.nextUrl.pathname;
  const [, area, id] = path.split("/");

  // The shared agent portal link (/agent-portal, no id): agents land on their own portal, the owner
  // on the Agents page, and anyone else signs in first (an agent is then taken to their portal).
  if (area === "agent-portal" && !id) {
    if (me?.authenticated && me.role === "agent" && me.id) {
      return NextResponse.redirect(new URL(`/agent-portal/${encodeURIComponent(me.id)}`, request.url));
    }
    if (me?.authenticated && me.role === "admin") {
      return NextResponse.redirect(new URL("/dashboards/agents", request.url));
    }
    const signIn = new URL("/login", request.url);
    if (reason && reason !== "no-cookie") signIn.searchParams.set("reason", reason);
    return NextResponse.redirect(signIn);
  }

  let allowed = false;
  let suspended = false;
  if (me?.authenticated && area === "super-admin") {
    allowed = me.role === "admin" && me.super === true; // the platform super admin only
  } else if (me?.authenticated && me.suspended && !me.super) {
    suspended = true; // the business was suspended by the platform administrator
  } else if (me?.authenticated) {
    if (me.role === "admin") allowed = true;
    else if (area === "agent-portal") allowed = me.role === "agent" && me.id === id;
  }

  // Signed in, but not the super admin: send them to their own dashboard instead of the login page.
  if (!allowed && me?.authenticated && area === "super-admin" && !suspended) {
    return NextResponse.redirect(new URL("/dashboards", request.url));
  }

  if (!allowed) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", path);
    const why = suspended ? "suspended" : (reason && reason !== "no-cookie" ? reason : null);
    if (why) loginUrl.searchParams.set("reason", why);
    return NextResponse.redirect(loginUrl);
  }
  // Signed-in pages are never kept by the browser, so Back / Forward after signing out (or after the
  // sign-in ran out) asks again instead of showing an old copy of the dashboard.
  const response = NextResponse.next();
  response.headers.set("Cache-Control", "no-store, must-revalidate");
  return response;
}

export const config = {
  matcher: ["/dashboards/:path*", "/agent-portal/:path*", "/super-admin/:path*", "/api/:path*", "/webhooks/:path*", { source: "/:path*", has: [{ type: "host", value: "[a-z0-9]+\\.devices\\..+" }] }],
};
