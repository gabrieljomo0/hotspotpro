import { NextResponse } from "next/server";
import { clientIp, limited } from "@/server/limit";
import { placeOrder, startOrderPayment } from "@/server/shop";
import { addAudit } from "@/server/store";
import { portalOrigin, publicOrigin } from "@/server/provision";

// Public: POST { items: [{ productId, qty }], name, phone, email?, region, address, note?, pay?: "online" | "delivery" }.
// Places the order. With pay "online" it also returns a Paystack checkout link (card or Mobile Money);
// otherwise the buyer pays on delivery and the super admin calls back to confirm.
export async function POST(request: Request) {
  if (limited(`shop-order|${clientIp(request)}`, 10, 10 * 60 * 1000)) {
    return NextResponse.json({ message: "Too many orders from here. Wait a few minutes." }, { status: 429 });
  }
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const result = placeOrder(body);
  if ("error" in result) return NextResponse.json({ message: result.error }, { status: 400 });
  addAudit({ type: "site", text: `New shop order ${result.order.number} from ${result.order.name}`, actor: "shop" });
  if (result.order.payment?.method !== "online") return NextResponse.json(result);
  const site = portalOrigin(publicOrigin(request));
  const pay = await startOrderPayment(result.order.id, `${site}/shop/cart?paid=${encodeURIComponent(result.order.id)}`);
  // The order is kept either way: if checkout can't start, we call the buyer as for pay on delivery.
  return NextResponse.json({ ...result, ...("url" in pay ? { payUrl: pay.url } : { payError: pay.error }) });
}
