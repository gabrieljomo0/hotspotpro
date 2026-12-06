import { NextResponse } from "next/server";
import { billingSummary } from "@/server/billing";
import { billingSession } from "@/server/billingAuth";

// The business's subscription payments: price, saved payment method, automatic renewal, history.
export async function GET(request: Request) {
  const who = billingSession(request);
  if ("denied" in who) return who.denied;
  return NextResponse.json(billingSummary(who.tenantId), { headers: { "Cache-Control": "no-store" } });
}
