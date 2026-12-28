import { NextResponse } from "next/server";
import { clientIp, limited } from "@/server/limit";
import { listOrders, verifyOrderPayment } from "@/server/shop";
import { invoiceLink } from "@/server/shopAlerts";

// Public: GET ?id=<order id> after the buyer comes back from Paystack. Asks Paystack whether the order is paid.
export async function GET(request: Request) {
  if (limited(`shop-verify|${clientIp(request)}`, 30, 10 * 60 * 1000)) {
    return NextResponse.json({ message: "Too many checks. Wait a few minutes." }, { status: 429 });
  }
  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!/^so_[a-f0-9]{10}$/.test(id)) return NextResponse.json({ message: "Unknown order." }, { status: 400 });
  const result = await verifyOrderPayment(id);
  if ("error" in result) return NextResponse.json({ message: result.error }, { status: 400 });
  // The invoice for WhatsApp has the buyer's address: only for a day after the order.
  const order = result.paid ? listOrders().find((o) => o.id === id) : undefined;
  return NextResponse.json({ ...result, whatsapp: order && Date.now() - Date.parse(order.createdAt) < 24 * 3600_000 ? invoiceLink(order) : "" }, { headers: { "cache-control": "no-store" } });
}
