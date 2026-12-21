import { NextResponse } from "next/server";
import { publicIsp, subsOfTenant } from "@/server/ispSubscriptions";
import { ownerTenant } from "../access";

// The business's own ISP subscriptions (dashboard → ISP subscription).
export async function GET(request: Request) {
  const tenantId = ownerTenant(request);
  if (!tenantId) return NextResponse.json({ message: "Only the business owner can see ISP subscriptions." }, { status: 403 });
  return NextResponse.json({ ...publicIsp(), subs: subsOfTenant(tenantId) }, { headers: { "Cache-Control": "no-store" } });
}
