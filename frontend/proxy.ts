import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

// Runs before every protected page. It asks the backend who the signed-in person is
// (the backend owns the login cookie and the secret that signs it):
//   /super-admin/*           -> the platform super admin only
//   /dashboards/*            -> admin only (a business owner, or the super admin)
//   /agent-portal/<id>       -> admin, or that agent (signed in as them)
//   /installer-portal/<id>   -> admin, or that installer
// Anyone else is sent to /login (remembering where they were headed).
const BACKEND = (process.env.HOTSPOTPRO_BACKEND_URL || "http://127.0.0.1:4000").replace(/\/+$/, "");

type Me = { authenticated?: boolean; role?: "admin" | "agent" | "installer"; id?: string; super?: boolean; suspended?: boolean };

type Check = { me: Me | null; reason: "no-cookie" | "backend-down" | "rejected" | null };

async function whoAmI(request: NextRequest): Promise<Check> {
  const cookie = request.headers.get("cookie");
  if (!cookie || !cookie.includes("hotspotpro_session")) return { me: null, reason: "no-cookie" };
  try {
    const response = await fetch(`${BACKEND}/api/auth/me`, { headers: { cookie }, cache: "no-store", signal: AbortSignal.timeout(4000) });
    if (!response.ok) return { me: null, reason: "rejected" };
    return { me: (await response.json()) as Me, reason: null };
  } catch {
    return { me: null, reason: "backend-down" }; // backend not running; the login page explains
  }
}

/**
 * Calls to the API pass through here on their way to the backend. The visitor's real address (set by the
 * hosting platform, not by the visitor) is added and signed with HOTSPOTPRO_PROXY_SECRET, so the backend's
 * rate limits count real people; anything a visitor sends in those headers is thrown away first.
 */
function signApiRequest(request: NextRequest) {
  const headers = new Headers(request.headers);
  headers.delete("x-hp-proxy");
  headers.delete("x-hp-client-ip");
  const secret = process.env.HOTSPOTPRO_PROXY_SECRET;
  if (secret) {
    const ip = request.headers.get("x-real-ip") || request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "";
    headers.set("x-hp-proxy", secret);
    if (ip) headers.set("x-hp-client-ip", ip);
  }
  return NextResponse.next({ request: { headers } });
}

export async function proxy(request: NextRequest) {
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
    else if (area === "installer-portal") allowed = me.role === "installer" && me.id === id;
  }

  // An installer outside a client's business (or whose help access just ended): back to their own portal.
  if (!allowed && me?.authenticated && me.role === "installer" && me.id && area === "dashboards") {
    return NextResponse.redirect(new URL(`/installer-portal/${encodeURIComponent(me.id)}`, request.url));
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
  return NextResponse.next();
}

export const config = {
  matcher: ["/dashboards/:path*", "/agent-portal/:path*", "/installer-portal/:path*", "/super-admin/:path*", "/api/:path*", "/webhooks/:path*"],
};
