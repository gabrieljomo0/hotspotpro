import { NextResponse } from "next/server";
import { publicSite } from "@/server/siteSettings";
import { billingCurrency } from "@/server/billing";

// Public: the landing page's menu, extra links and pricing, as set by the super admin.
export async function GET() {
  return NextResponse.json({ ...publicSite(), currency: billingCurrency() }, { headers: { "cache-control": "no-store" } });
}
