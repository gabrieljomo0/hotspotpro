import { NextResponse } from "next/server";
import { closeNotice, liveFor, notClosed } from "@/server/announcements";
import { sessionFromRequest } from "@/server/auth";
import { greetingsAllowed, mayGreet } from "@/server/greetings";
import { currentTenantId } from "@/server/store";

// Public: the announcements and holiday greetings showing right now. ?for=site&tz=Africa/Accra (the website, anyone;
// the time zone says which country's holidays) or ?for=dashboards (business dashboards: also the ones sent only
// to the signed-in business), or ?for=agents (its agents' dashboards: the greetings). Nothing private is in them.
/** POST { id }: this person closed it on their dashboard. */
export async function POST(request: Request) {
  const session = sessionFromRequest(request), tenantId = currentTenantId();
  if (!session || !tenantId) return NextResponse.json({ message: "Sign in first." }, { status: 401 });
  const body = (await request.json().catch(() => ({}))) as { id?: unknown };
  if (typeof body.id === "string") closeNotice(session.role === "agent" ? "agents" : "dashboards", tenantId, session.sub, body.id);
  return NextResponse.json({ ok: true });
}

export async function GET(request: Request) {
  const query = new URL(request.url).searchParams;
  const asked = query.get("for");
  const audience = asked === "dashboards" || asked === "agents" ? asked : "site";
  const session = audience === "site" ? null : sessionFromRequest(request);
  const greets = audience === "dashboards" && greetingsAllowed() && mayGreet(session);
  const list = liveFor(audience, audience === "site" ? null : currentTenantId(), query.get("tz")).filter(session ? notClosed(session.sub) : () => true);
  return NextResponse.json(
    { announcements: list.map((a) => (greets && "holiday" in a ? { ...a, linkUrl: `/dashboards/greetings?day=${a.holiday}`, linkLabel: "Wish your customers" } : a)) },
    { headers: { "cache-control": "no-store" } },
  );
}
