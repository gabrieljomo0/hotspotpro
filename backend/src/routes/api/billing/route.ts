import { NextResponse } from "next/server";
import { billingSummary, choosePlan } from "@/server/billing";
import { billingSession } from "@/server/billingAuth";

// The business's subscription payments: price, saved payment method, automatic renewal, history.
export async function GET(request: Request) {
  const who = billingSession(request);
  if ("denied" in who) return who.denied;
  return NextResponse.json(billingSummary(who.tenantId), { headers: { "Cache-Control": "no-store" } });
}

// PUT { plan: "percent" }: back to the share of sales. The flat fee starts with its first payment.
export async function PUT(request: Request) {
  const who = billingSession(request);
  if ("denied" in who) return who.denied;
  const body = (await request.json().catch(() => ({}))) as { plan?: string };
  const result = choosePlan(who.tenantId, body.plan);
  return "error" in result ? NextResponse.json({ message: result.error }, { status: 400 }) : NextResponse.json(result);
}
