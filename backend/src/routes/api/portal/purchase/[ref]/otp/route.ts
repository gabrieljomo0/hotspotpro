import { NextResponse } from "next/server";
import { clientIp, limited } from "@/server/limit";
import { getPayment } from "@/server/store";
import { submitPurchaseOtp } from "@/server/purchase";

// Public (the reference is long and random): POST { otp } — Telecel on Paystack, the code from the customer's phone.
export async function POST(request: Request, { params }: { params: Promise<{ ref: string }> }) {
  if (limited(`buy-otp|${clientIp(request)}`, 10, 10 * 60_000)) {
    return NextResponse.json({ message: "Too many tries. Wait a few minutes." }, { status: 429 });
  }
  const { ref } = await params;
  const payment = /^[A-Z0-9]{8,40}$/.test(ref) ? getPayment(ref) : null;
  if (!payment) return NextResponse.json({ message: "Unknown payment." }, { status: 404 });
  const body = (await request.json().catch(() => ({}))) as { otp?: unknown };
  const result = await submitPurchaseOtp(payment, String(body.otp ?? "").trim());
  if (!result.ok) return NextResponse.json({ message: result.message }, { status: 400 });
  return NextResponse.json({ status: result.payment.status });
}
