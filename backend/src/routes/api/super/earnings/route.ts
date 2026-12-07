import { NextResponse } from "next/server";
import { billingCurrency, monthlyPrice } from "@/server/billing";
import { isDenied, requireSuper } from "@/server/superGuard";
import { platformEarnings } from "@/server/superStats";

// Super admin: what HotspotPro itself earns — subscription payments, renewals due, failed renewals.
export async function GET(request: Request) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  return NextResponse.json(platformEarnings(monthlyPrice(), billingCurrency()), { headers: { "Cache-Control": "no-store" } });
}
