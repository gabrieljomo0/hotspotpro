import { NextResponse } from "next/server";
import { liveFor } from "@/server/announcements";
import { currentTenantId } from "@/server/store";

// Public: the announcements showing right now. ?for=site (the website, anyone) or ?for=dashboards
// (business dashboards: also the ones sent only to the signed-in business). Nothing private is in them.
export async function GET(request: Request) {
  const audience = new URL(request.url).searchParams.get("for") === "dashboards" ? "dashboards" : "site";
  return NextResponse.json({ announcements: liveFor(audience, audience === "dashboards" ? currentTenantId() : null) }, { headers: { "cache-control": "no-store" } });
}
