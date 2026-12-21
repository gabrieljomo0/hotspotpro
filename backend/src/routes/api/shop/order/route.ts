import { NextResponse } from "next/server";
import { clientIp, limited } from "@/server/limit";
import { placeOrder } from "@/server/shop";
import { addAudit } from "@/server/store";

// Public: POST { items: [{ productId, qty }], name, phone, email?, region, address, note? } — place an order.
// Nothing is charged: the super admin calls back to confirm, take payment and ship.
export async function POST(request: Request) {
  if (limited(`shop-order|${clientIp(request)}`, 10, 10 * 60 * 1000)) {
    return NextResponse.json({ message: "Too many orders from here. Wait a few minutes." }, { status: 429 });
  }
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const result = placeOrder(body);
  if ("error" in result) return NextResponse.json({ message: result.error }, { status: 400 });
  addAudit({ type: "site", text: `New shop order ${result.order.number} from ${result.order.name}`, actor: "shop" });
  return NextResponse.json(result);
}
