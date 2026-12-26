import { NextResponse } from "next/server";
import { liveFor } from "@/server/announcements";
import { sessionFromRequest } from "@/server/auth";
import { greetingsAllowed, mayGreet } from "@/server/greetings";
import { currentTenantId } from "@/server/store";

// Public: the announcements and holiday greetings showing right now. ?for=site&tz=Africa/Accra (the website, anyone;
// the time zone says which country's holidays) or ?for=dashboards (business dashboards: also the ones sent only
// to the signed-in business), or ?for=agents (its agents' dashboards: the greetings). Nothing private is in them.
export async function GET(request: Request) {
  const query = new URL(request.url).searchParams;
  const asked = query.get("for");
  const audience = asked === "dashboards" || asked === "agents" ? asked : "site";
  const greets = audience === "dashboards" && greetingsAllowed() && mayGreet(sessionFromRequest(request));
  const list = liveFor(audience, audience === "site" ? null : currentTenantId(), query.get("tz"));
  return NextResponse.json(
    { announcements: list.map((a) => (greets && "holiday" in a ? { ...a, linkUrl: `/dashboards/greetings?day=${a.holiday}`, linkLabel: "Wish your customers" } : a)) },
    { headers: { "cache-control": "no-store" } },
  );
}
