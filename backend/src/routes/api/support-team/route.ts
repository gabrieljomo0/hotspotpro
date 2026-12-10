import { NextResponse } from "next/server";
import { sessionFromRequest } from "@/server/auth";
import { dashboardSupport } from "@/server/siteSettings";

// Business dashboards → Help & Support: the HotspotPro support team and how to reach them,
// as the super admin set them (Super admin → Support team). Signed-in people only.
export async function GET(request: Request) {
  if (!sessionFromRequest(request)) return NextResponse.json({ message: "Not signed in." }, { status: 401 });
  return NextResponse.json(dashboardSupport(), { headers: { "cache-control": "no-store" } });
}
