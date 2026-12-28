import { NextResponse } from "next/server";
import { clientIp, limited } from "@/server/limit";
import { listOrders, sayTransferSent, transferView } from "@/server/shop";
import { invoiceLink, sendOrderAlerts } from "@/server/shopAlerts";
import { shopperOf } from "@/server/shopCustomers";

// The buyer of an order paid by sending MoMo or a bank transfer, in the browser that placed it.
// GET ?id=<order id>: how much to send and to whom. POST { id, reference }: "I have sent it", with the transaction ID.
function mine(request: Request, id: unknown) {
  const who = shopperOf(request);
  return who ? listOrders().find((o) => o.id === id && o.payment?.method === "transfer" && o.customerId === who.customer.id && o.device === who.device) : undefined;
}
const missing = () => NextResponse.json({ message: "Unknown order." }, { status: 404 });

export async function GET(request: Request) {
  if (limited(`shop-transfer|${clientIp(request)}`, 60, 10 * 60_000)) return NextResponse.json({ message: "Too many tries. Wait a few minutes." }, { status: 429 });
  const order = mine(request, new URL(request.url).searchParams.get("id"));
  if (!order) return missing();
  return NextResponse.json({ transfer: transferView(order), whatsapp: order.payment?.saidAt ? invoiceLink(order) : "" }, { headers: { "cache-control": "no-store" } });
}

export async function POST(request: Request) {
  if (limited(`shop-sent|${clientIp(request)}`, 15, 10 * 60_000)) return NextResponse.json({ message: "Too many tries. Wait a few minutes." }, { status: 429 });
  const body = (await request.json().catch(() => ({}))) as { id?: unknown; reference?: unknown };
  const order = mine(request, body.id);
  if (!order) return missing();
  const result = sayTransferSent(order.id, body.reference);
  if ("error" in result) return NextResponse.json({ message: result.error }, { status: 400 });
  void sendOrderAlerts().catch(() => undefined);
  return NextResponse.json({ transfer: transferView(result.order), whatsapp: invoiceLink(result.order) });
}
