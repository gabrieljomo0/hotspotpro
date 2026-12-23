import { staffOf, staffPaymentFilter } from "@/server/staff";
import { NextResponse } from "next/server";
import { sessionFromRequest } from "@/server/auth";
import { askGateway } from "@/server/purchase";
import { getPayment } from "@/server/store";

// Admin: ask Hubtel or Paystack again about a payment that is not paid yet.
export async function POST(request: Request, { params }: { params: Promise<{ ref: string }> }) {
  const session = sessionFromRequest(request);
  if (!session || session.role !== "admin") return NextResponse.json({ message: "Admin only." }, { status: 401 });
  const { ref } = await params;
  const payment = getPayment(ref);
  if (!payment || (session.st && !staffPaymentFilter(staffOf(session))(payment))) return NextResponse.json({ message: "Unknown payment." }, { status: 404 });
  if (payment.gateway !== "hubtel" && payment.gateway !== "paystack") return NextResponse.json({ status: payment.status, message: "Only real payments can be checked again." });
  const answer = await askGateway(payment);
  return NextResponse.json({ answer, status: getPayment(ref)?.status });
}
