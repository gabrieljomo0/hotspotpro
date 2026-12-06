import { NextResponse } from "next/server";
import { verifyPayment } from "@/server/billing";
import { billingSession } from "@/server/billingAuth";

// GET ?reference=…: after Paystack sends the owner back, check the payment and add the months.
export async function GET(request: Request) {
  const who = billingSession(request);
  if ("denied" in who) return who.denied;
  const reference = new URL(request.url).searchParams.get("reference") ?? "";
  const result = await verifyPayment(who.tenantId, reference);
  if ("error" in result) return NextResponse.json({ message: result.error }, { status: 400 });
  return NextResponse.json(result);
}
