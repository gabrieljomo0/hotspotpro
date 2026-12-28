import { NextResponse } from "next/server";
import { clientIp, limited } from "@/server/limit";
import { portalOrigin, publicOrigin } from "@/server/provision";
import { listOrders, orderCode, orderPrompt, payOnDelivery, promptOrder, startOrderPayment } from "@/server/shop";
import { invoiceLink, sendOrderAlerts } from "@/server/shopAlerts";
import { shopperOf } from "@/server/shopCustomers";

// Paying a shop order with a Mobile Money PIN prompt, in the browser that placed it.
// GET ?id=<order id>: how far the payment is. POST { id, action: "send", phone }: send the prompt (again)
//   | { id, action: "code", otp } | { id, action: "card" }: Paystack's page instead | { id, action: "delivery" }: pay when it arrives.
function mine(request: Request, id: unknown) {
  const who = shopperOf(request);
  return who ? listOrders().find((o) => o.id === id && o.customerId === who.customer.id && o.device === who.device) : undefined;
}
const no = (message: string, status = 400) => NextResponse.json({ message }, { status });
const answer = (id: string, state: { status: string; message: string } | { error: string }) => {
  if ("error" in state) return no(state.error);
  const order = listOrders().find((o) => o.id === id);
  return NextResponse.json({ ...state, number: order?.number, total: order?.total, currency: order?.currency, whatsapp: order && state.status === "paid" ? invoiceLink(order) : "" }, { headers: { "cache-control": "no-store" } });
};

export async function GET(request: Request) {
  // Asked every few seconds while the buyer types their PIN.
  if (limited(`shop-prompt-look|${clientIp(request)}`, 300, 10 * 60_000)) return no("Too many checks. Wait a few minutes.", 429);
  const order = mine(request, new URL(request.url).searchParams.get("id"));
  return order ? answer(order.id, await orderPrompt(order.id)) : no("Unknown order.", 404);
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { id?: unknown; action?: unknown; phone?: unknown; otp?: unknown };
  const order = mine(request, body.id);
  if (!order) return no("Unknown order.", 404);
  if (limited(`shop-prompt|${clientIp(request)}`, 20, 10 * 60_000) || limited(`shop-prompt|${order.id}`, 8, 60 * 60_000)) return no("Too many tries. Wait a few minutes.", 429);
  if (body.action === "send") return answer(order.id, await promptOrder(order.id, body.phone));
  if (body.action === "code") return answer(order.id, await orderCode(order.id, body.otp));
  if (body.action === "card") {
    const r = await startOrderPayment(order.id, `${portalOrigin(publicOrigin(request))}/shop/cart?paid=${encodeURIComponent(order.id)}`);
    return "error" in r ? no(r.error) : NextResponse.json({ payUrl: r.url });
  }
  if (body.action === "delivery") {
    const r = payOnDelivery(order.id);
    if ("error" in r) return no(r.error);
    void sendOrderAlerts().catch(() => undefined);
    return NextResponse.json({ order: r.order, whatsapp: invoiceLink(r.order) });
  }
  return no("Unknown action.");
}
