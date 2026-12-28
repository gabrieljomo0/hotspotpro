import { NextResponse } from "next/server";
import { clientIp, limited } from "@/server/limit";
import { placeOrder, promptOrder, startOrderPayment, transferView } from "@/server/shop";
import { shopperOf } from "@/server/shopCustomers";
import { invoiceLink, sendOrderAlerts } from "@/server/shopAlerts";
import { addAudit } from "@/server/store";
import { portalOrigin, publicOrigin } from "@/server/provision";

// Public: POST { items: [{ productId, qty }], name, phone, email?, region, address, note?, pay?: "prompt" | "online" | "momo" | "bank" | "delivery", payPhone? }.
// Places the order. With pay "online" it also returns a Paystack checkout link (card or Mobile Money);
// "prompt" sends the Mobile Money PIN prompt to payPhone (order/prompt goes on from there);
// "momo" and "bank" return the shop's own account to send the money to (order/transfer goes on from there);
// otherwise the buyer pays on delivery and the super admin calls back to confirm.
export async function POST(request: Request) {
  if (limited(`shop-order|${clientIp(request)}`, 10, 10 * 60 * 1000)) {
    return NextResponse.json({ message: "Too many orders from here. Wait a few minutes." }, { status: 429 });
  }
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  // A shop account (name and phone) comes first.
  const who = shopperOf(request);
  if (!who) return NextResponse.json({ message: "Enter your name and phone number first.", needAccount: true }, { status: 401 });
  const result = placeOrder(body, { customerId: who.customer.id, device: who.device });
  if ("error" in result) return NextResponse.json({ message: result.error }, { status: 400 });
  addAudit({ type: "site", text: `New shop order ${result.order.number} from ${result.order.name}`, actor: "shop" });
  // The super admin is told straight away; the buyer does not wait for it.
  const tell = () => void sendOrderAlerts().catch(() => undefined);
  // The buyer sends the money next; the super admin hears of it when they say it is sent (or say nothing for a while).
  if (result.order.payment?.method === "transfer") return NextResponse.json({ ...result, transfer: transferView(result.order) });
  if (result.order.payment?.method !== "online") { tell(); return NextResponse.json({ ...result, whatsapp: invoiceLink(result.order) }); }
  if (body.pay === "prompt") {
    const prompt = await promptOrder(result.order.id, body.payPhone);
    return NextResponse.json({ ...result, prompt: "error" in prompt ? { status: "failed", message: prompt.error } : prompt });
  }
  const site = portalOrigin(publicOrigin(request));
  const pay = await startOrderPayment(result.order.id, `${site}/shop/cart?paid=${encodeURIComponent(result.order.id)}`);
  if ("error" in pay) tell();
  // The order is kept either way: if checkout can't start, we call the buyer as for pay on delivery.
  return NextResponse.json({ ...result, ...("url" in pay ? { payUrl: pay.url } : { payError: pay.error, whatsapp: invoiceLink({ ...result.order, payment: { method: "online", status: "failed" } }) }) });
}
