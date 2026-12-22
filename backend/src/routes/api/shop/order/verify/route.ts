import { NextResponse } from "next/server";
import { clientIp, limited } from "@/server/limit";
import { verifyOrderPayment } from "@/server/shop";

// Public: GET ?id=<order id> after the buyer comes back from Paystack. Asks Paystack whether the order is paid.
export async function GET(request: Request) {
  if (limited(`shop-verify|${clientIp(request)}`, 30, 10 * 60 * 1000)) {
    return NextResponse.json({ message: "Too many checks. Wait a few minutes." }, { status: 429 });
  }
  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!/^so_[a-f0-9]{10}$/.test(id)) return NextResponse.json({ message: "Unknown order." }, { status: 400 });
  const result = await verifyOrderPayment(id);
  if ("error" in result) return NextResponse.json({ message: result.error }, { status: 400 });
  return NextResponse.json(result);
}
