import { NextResponse } from "next/server";
import { liveFor } from "@/server/announcements";

// Public: the announcements showing right now. ?for=site (the website, anyone) or ?for=dashboards
// (business dashboards). Nothing private is in them, so no sign-in is needed.
export async function GET(request: Request) {
  const audience = new URL(request.url).searchParams.get("for") === "dashboards" ? "dashboards" : "site";
  return NextResponse.json({ announcements: liveFor(audience) }, { headers: { "cache-control": "no-store" } });
}
